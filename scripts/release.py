"""Create and verify the paired OPTIMIZED release using only Python stdlib.

Operational entrypoint. Historical packagers are archived under docs/history.
Wallet/browser/MongoDB runtime paths are never selected or started here.
"""
from pathlib import Path, PurePosixPath
import argparse
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from urllib.parse import unquote
from uuid import uuid4
import zipfile

from release_security import scan

ROOT = Path(__file__).resolve().parents[1]
PREFIX = 'NFT-Event-Ticketing-OPTIMIZED'
EXCLUDED = {'node_modules', '.git', '.local', '.cache', 'dist', 'artifacts', 'cache', 'coverage', 'test-results', '__pycache__', 'dist-submission'}
FORBIDDEN_EXT = {'.zip', '.crx', '.key', '.pem', '.p12', '.pfx', '.keystore', '.exe', '.dll', '.jar', '.pyc'}
ROOT_FILES = ['README.md', 'TASKS.md', 'package.json', 'package-lock.json', 'tsconfig.base.json', 'eslint.config.js', 'docker-compose.yml', '.env.example', '.gitignore', '.npmrc']


def now():
    return dt.datetime.now(dt.timezone.utc).isoformat()


def sha(data):
    return hashlib.sha256(data).hexdigest()


def read_json(path):
    return json.loads(Path(path).read_text(encoding='utf-8-sig'))


def save(path, data):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def require(condition, message):
    if not condition:
        raise ValueError(message)


def safe_name(name):
    parts = PurePosixPath(name).parts
    return (bool(parts) and '/'.join(parts) == name and not name.startswith('/') and '\\' not in name and ':' not in name
            and '..' not in parts and '\0' not in name and all(not part.endswith(('.', ' ')) for part in parts)
            and not any(re.fullmatch(r'(?i)(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?', part) for part in parts))


def permitted(name):
    path = PurePosixPath(name)
    return (safe_name(name) and not set(path.parts) & EXCLUDED
            and not (path.name.startswith('.env') and path.name != '.env.example')
            and not re.search(r'(?i)(\.private\.|credentials|browser-profile)', path.name)
            and path.suffix.lower() not in FORBIDDEN_EXT
            and not (name.startswith('packages/contracts/') and {'types', 'typechain-types'} & set(path.parts)))


def select_files(root=ROOT):
    source, evidence = {}, {}
    for name in ROOT_FILES:
        require((root / name).is_file(), 'Missing required source file: ' + name)
        source[name] = root / name
    for folder in ['apps', 'packages', 'scripts', 'docs', '.agents']:
        for current, dirs, files in os.walk(root / folder):
            dirs[:] = [name for name in dirs if name not in EXCLUDED and not (Path(current) / name).is_symlink()]
            for file in files:
                path = Path(current) / file
                name = path.relative_to(root).as_posix()
                if path.is_symlink() or not permitted(name):
                    continue
                target = evidence if name.startswith(('docs/evidence/', 'docs/history/', '.agents/')) else source
                target[name] = path
    # Preserve metadata referenced by immutable historical evidence indexes.
    for file in ['verification.json', 'latest.json']:
        path = root / 'dist-submission' / file
        if path.is_file():
            evidence[path.relative_to(root).as_posix()] = path
    return source, evidence


def write_zip(files, path, manifest_name):
    manifest = []
    with zipfile.ZipFile(path, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for name, file in sorted(files.items()):
            data = file.read_bytes()
            archive.writestr(name, data)
            manifest.append({'path': name, 'bytes': len(data), 'sha256': sha(data)})
        encoded = (json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode()
        archive.writestr(manifest_name, encoded)
    return {'file': path.name, 'bytes': path.stat().st_size, 'sha256': sha(path.read_bytes()),
            'files': len(manifest), 'entries': len(manifest) + 1, 'manifest': manifest_name, 'manifestSha256': sha(encoded)}


def extract_verified(path, destination, manifest_name, used=None, nested_archives=()):
    used = used if used is not None else set()
    allowed_nested = set(nested_archives)
    require(all(safe_name(name) and '/' not in name and name.endswith('.zip') for name in allowed_nested),
            'Invalid nested archive allowlist')
    destination.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(path) as archive:
        names = archive.namelist()
        require(len(names) == len({name.casefold() for name in names}), 'Duplicate ZIP path')
        require(all(safe_name(name) for name in names), 'Unsafe ZIP path')
        require(all(name in {manifest_name, 'dist-submission/verification.json', 'dist-submission/latest.json'} or name in allowed_nested or permitted(name) for name in names), 'Forbidden runtime/secret ZIP path')
        require(sum(entry.file_size for entry in archive.infolist()) <= 512 * 1024 * 1024, 'Archive exceeds public payload size limit')
        require(all((entry.external_attr >> 16) & 0o170000 != 0o120000 for entry in archive.infolist()), 'ZIP symlink forbidden')
        require(not used.intersection(name.casefold() for name in names), 'Overlapping source/evidence files')
        require(archive.testzip() is None, 'ZIP CRC failed')
        manifest = json.loads(archive.read(manifest_name))
        expected = {item['path'] for item in manifest} | {manifest_name}
        require(len(expected) == len(manifest) + 1 and set(names) == expected, 'Manifest missing/extra/duplicate files')
        for item in manifest:
            require(safe_name(item['path']), 'Unsafe manifest path')
            data = archive.read(item['path'])
            require(len(data) == item['bytes'] and sha(data) == item['sha256'], 'Manifest hash/size mismatch: ' + item['path'])
        archive.extractall(destination)
        for item in manifest:
            data = (destination / item['path']).read_bytes()
            require(len(data) == item['bytes'] and sha(data) == item['sha256'], 'Extracted file differs: ' + item['path'])
        used.update(name.casefold() for name in names)
    return {'status': 'PASS', 'files': len(manifest), 'entries': len(names), 'missing': [], 'extra': [], 'hashMismatches': [], 'duplicates': [], 'unsafePaths': [], 'crc': True}


def check_links(root):
    count = 0
    documents = [root / 'README.md', root / 'TASKS.md', *(root / 'docs').rglob('*.md')]
    for file in documents:
        for match in re.finditer(r'!?\[[^\]\n]*\]\(([^)\n]+)\)', file.read_text(encoding='utf-8-sig')):
            target = match.group(1).strip().strip('<>')
            if re.match(r'^(?:https?:|mailto:|#)', target):
                continue
            path = (file.parent / unquote(target.split('#')[0])).resolve()
            require(path.is_relative_to(root.resolve()) and path.exists(), 'Broken/escaping document link: ' + str(file.relative_to(root)) + ' -> ' + target)
            count += 1
    return {'status': 'PASS', 'localLinksChecked': count, 'broken': [], 'scope': 'Project Markdown; historical raw .md.txt snapshots and development-tool guides retain original context'}


def verify_pair(folder, work, ocr=False, cache=None):
    started = now()
    merged = work / 'extracted'
    require(not merged.exists(), 'Verification extraction must be new')
    used, results, archives = set(), {}, {}
    for kind, manifest in [('SOURCE', 'SUBMISSION_MANIFEST.json'), ('EVIDENCE', 'EVIDENCE_MANIFEST.json')]:
        path = folder / f'{PREFIX}-{kind}.zip'
        results[kind.lower()] = extract_verified(path, merged, manifest, used)
        with zipfile.ZipFile(path) as archive:
            manifest_sha = sha(archive.read(manifest))
        archives[kind.lower()] = {'file': path.name, 'sha256': sha(path.read_bytes()), 'bytes': path.stat().st_size,
                                 'manifest': manifest, 'manifestSha256': manifest_sha, **results[kind.lower()]}
    ledger = read_json(merged / 'docs/evidence/optimization/latest.json')
    for field in ['testedFiles', 'protectedFiles', 'historicalEvidence']:
        for name, expected in ledger.get(field, {}).items():
            require(sha((merged / name).read_bytes()) == expected, field + ' mismatch: ' + name)
    index = read_json(merged / ledger['evidenceIndex'])
    for item in index['files']:
        data = (merged / item['path']).read_bytes()
        require(sha(data) == item['sha256'] and len(data) == item['bytes'], 'Evidence index mismatch: ' + item['path'])
    files = {path.relative_to(merged).as_posix(): path for path in merged.rglob('*') if path.is_file()}
    security = scan(files, ROOT, ocr=ocr, cache=cache)
    require(security['passed'], 'Public-file security scan found paths/rules: ' + json.dumps(security['findings']))
    links = check_links(merged)
    return {'startedAt': started, 'endedAt': now(), 'passed': True, 'archives': archives, 'manifests': results,
            'links': links, 'indexedEvidenceFiles': len(index['files']), 'historicalEvidenceFilesUnchanged': len(ledger.get('historicalEvidence', {})),
            'protectedFilesUnchanged': len(ledger.get('protectedFiles', {})), 'security': security, 'extractDirectory': str(merged)}


def rebuild(extracted, evidence_folder):
    npm = shutil.which('npm.cmd' if os.name == 'nt' else 'npm')
    require(npm, 'npm unavailable')
    node = shutil.which('node')
    npm_cli = Path(npm).parent / 'node_modules/npm/bin/npm-cli.js'
    prefix = [node, str(npm_cli)] if npm_cli.is_file() else [npm]
    environment = {**os.environ, 'MONGOMS_DISABLE_POSTINSTALL': '1'}
    commands = []
    for name, args in [('npm-ci', ['ci', '--no-audit', '--no-fund']), ('build', ['run', 'build']), ('typecheck', ['run', 'typecheck']),
                       ('contract', ['run', 'test', '-w', '@nfticket/contracts']), ('unit', ['run', 'test:unit', '-w', '@nfticket/web']), ('preflight-unit', ['run', 'demo:check:test'])]:
        started = now()
        log = evidence_folder / (name + '.txt')
        with log.open('wb') as output:
            result = subprocess.run(prefix + args, cwd=extracted, env=environment, stdout=output, stderr=subprocess.STDOUT)
        commands.append({'command': 'npm ' + ' '.join(args), 'cwd': str(extracted), 'startedAt': started, 'endedAt': now(),
                         'exitCode': result.returncode, 'log': str(log), 'logSha256': sha(log.read_bytes())})
        save(evidence_folder / 'commands.json', commands)
        require(result.returncode == 0, 'Extracted-source command failed: ' + commands[-1]['command'])
    return commands


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['pack', 'verify'])
    parser.add_argument('--output', type=Path, default=ROOT.parent)
    parser.add_argument('--ocr', action='store_true', help='Require installed Tesseract and inspect every PNG')
    parser.add_argument('--rebuild', action='store_true', help='npm ci/build/typecheck/tests in independent extraction; never edits ZIPs')
    args = parser.parse_args()
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    work = output / '.nfticket-optimized-verification' / uuid4().hex
    work.mkdir(parents=True)
    cache = {}
    if args.action == 'pack':
        ledger_path = ROOT / 'docs/evidence/optimization/latest.json'
        ledger = read_json(ledger_path)
        require(ledger['requiredChecksPassed'] and ledger['openP0P1'] == 0, 'Required checks/open P0/P1 prevent release')
        for name, expected in ledger['testedFiles'].items():
            require(sha((ROOT / name).read_bytes()) == expected, 'Source changed since tests: ' + name)
        source, evidence = select_files()
        index_name = ledger['evidenceIndex']
        evidence.pop(index_name, None)
        save(ROOT / index_name, {'pathsRelativeTo': 'Common extraction root of SOURCE and EVIDENCE', 'selfHash': 'Covered by EVIDENCE_MANIFEST.json',
                                'files': [{'path': name, 'bytes': path.stat().st_size, 'sha256': sha(path.read_bytes())} for name, path in sorted(evidence.items())]})
        evidence[index_name] = ROOT / index_name
        security = scan({**source, **evidence}, ROOT, ocr=args.ocr, cache=cache)
        require(security['passed'], 'Security findings: ' + json.dumps(security['findings']))
        pending = work / 'pending'
        pending.mkdir()
        write_zip(source, pending / f'{PREFIX}-SOURCE.zip', 'SUBMISSION_MANIFEST.json')
        write_zip(evidence, pending / f'{PREFIX}-EVIDENCE.zip', 'EVIDENCE_MANIFEST.json')
        verified = verify_pair(pending, work, args.ocr, cache)
        for kind in ['SOURCE', 'EVIDENCE']:
            target = output / f'{PREFIX}-{kind}.zip'
            if target.exists():
                shutil.copy2(target, work / ('previous-' + target.name))
            os.replace(pending / target.name, target)
    else:
        verified = verify_pair(output, work, args.ocr, cache)
        ledger = read_json(Path(verified['extractDirectory']) / 'docs/evidence/optimization/latest.json')
    verified['command'] = 'python scripts/release.py ' + ' '.join(sys.argv[1:])
    verified['exitCode'] = 0
    verified['buildFromExtractedSource'] = {'executed': False}
    if args.rebuild:
        verified['buildFromExtractedSource'] = {'executed': True, 'commands': rebuild(Path(verified['extractDirectory']), work)}
        for name, expected in ledger['testedFiles'].items():
            require(sha((Path(verified['extractDirectory']) / name).read_bytes()) == expected, 'Build modified tested source: ' + name)
        verified['buildFromExtractedSource']['testedSourceUnchangedAfterBuild'] = True
    for item in verified['archives'].values():
        require(sha((output / item['file']).read_bytes()) == item['sha256'], 'Published ZIP changed during verification')
        save(output / (item['file'] + '.receipt.json'), {**item, 'verifiedAt': now(), 'verification': PREFIX + '.verification.json'})
    verified['endedAt'] = now()
    acceptance = {'schemaVersion': 1, 'archives': verified['archives'], 'currentRevision': ledger,
                  'historicalDeviceAcceptance': {'record': 'docs/evidence/manual-acceptance/results.json', 'status': '19 historical technical PASS; not rerun wholesale'},
                  'manualHumanSignoff': 'NOT TESTED', 'personalChrome': 'NOT TESTED', 'physicalCameraRerun': False}
    save(output / f'{PREFIX}.verification.json', verified)
    save(output / f'{PREFIX}.acceptance.json', acceptance)
    report = ['# NFTicket OPTIMIZED — xác minh', '', 'Kết quả manifest, giải nén, liên kết, dữ liệu bảo vệ và scan: **PASS**.', '',
              'Human signoff hai người: **NOT TESTED**. 19 ca thiết bị cũ là lịch sử; xem currentRevision để biết các test V2 thực tế.', '',
              '| Gói | Byte | File | SHA-256 |', '| --- | ---: | ---: | --- |']
    for item in verified['archives'].values():
        report.append(f'| {item["file"]} | {item["bytes"]} | {item["files"]} | `{item["sha256"]}` |')
    report += ['', f'Liên kết: {verified["links"]["localLinksChecked"]}; mục evidence: {verified["indexedEvidenceFiles"]}; file evidence lịch sử nguyên vẹn: {verified["historicalEvidenceFilesUnchanged"]}.', '',
               'Giải nén hai ZIP vào cùng một thư mục. Hash của ZIP chỉ ở sidecar. Không có node_modules, cache, MongoDB, browser profile hoặc file thông tin ví trong gói.', '',
               f'Scan: {verified["security"]["textFiles"]} file text, {verified["security"]["pngValidated"]} PNG hợp lệ, {verified["security"]["pngOCRScanned"]} PNG OCR; không phát hiện mẫu bí mật. Giới hạn scanner ghi trong JSON.', '',
               f'Clean install/build từ ZIP: {verified["buildFromExtractedSource"]["executed"]}. Lệnh, UTC, exit code và hash stdout xem verification JSON.', '']
    (output / f'{PREFIX}-VERIFICATION-REPORT.md').write_text('\n'.join(report), encoding='utf-8')
    names = [f'{PREFIX}-SOURCE.zip', f'{PREFIX}-EVIDENCE.zip', f'{PREFIX}-SOURCE.zip.receipt.json', f'{PREFIX}-EVIDENCE.zip.receipt.json', f'{PREFIX}.verification.json', f'{PREFIX}.acceptance.json', f'{PREFIX}-VERIFICATION-REPORT.md']
    (output / f'{PREFIX}-SHA256SUMS.txt').write_text('\n'.join(sha((output / name).read_bytes()) + '  ' + name for name in names) + '\n', encoding='utf-8')
    print(json.dumps({'passed': True, 'archives': verified['archives'], 'rebuildExecuted': args.rebuild, 'humanSignoff': 'NOT TESTED'}), flush=True)


if __name__ == '__main__':
    main()
