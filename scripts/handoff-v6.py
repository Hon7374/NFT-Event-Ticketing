"""Package a V6 candidate and verify the exact archives in an empty workspace."""
import argparse
import json
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

from handoff import select_demo
from release import ROOT, extract_verified, now, permitted, require, save, select_files, sha, write_zip
from release_security import scan


def files_under(directory, prefix):
    return {path.relative_to(ROOT).as_posix(): path for path in directory.rglob('*')
            if path.is_file() and not path.is_symlink() and permitted(path.relative_to(ROOT).as_posix())
            and not {'secrets', 'run-config', '__pycache__'} & set(path.relative_to(directory).parts)
            and (not prefix or path.suffix.lower() in {'.json', '.txt', '.log', '.md', '.png', '.csv'})}


def package(target, verification):
    require(not target.exists() and not verification.exists(), 'Choose fresh output and verification directories')
    target.mkdir(parents=True)
    verification.mkdir(parents=True)
    source, _ = select_files()
    source.update(files_under(ROOT / 'infra', False))
    source.update(files_under(ROOT / 'tests', False))
    source['.dockerignore'] = ROOT / '.dockerignore'
    source['foundry.toml'] = ROOT / 'foundry.toml'
    evidence = files_under(ROOT / 'docs/evidence/master-v6', True)
    defense = {key: value for key, value in source.items() if key.startswith('docs/defense/') or key in {
        'docs/DEMO_README.md', 'docs/DEMO_SCRIPT.md', 'docs/MASTER_V6_FINAL_REPORT.md'}}
    contracts = {key: value for key, value in source.items() if key.startswith((
        'packages/contracts/', 'packages/shared/', 'docs/architecture/', 'docs/security/', 'tests/security/')) or key in {
        'package.json', 'package-lock.json', '.npmrc', 'tsconfig.base.json', 'scripts/sync-abi.ts',
        'apps/api/package.json', 'apps/web/package.json', 'foundry.toml'}}
    contracts.update({key: value for key, value in evidence.items() if key.startswith('docs/evidence/master-v6/security/')
                      or 'compiled-artifacts' in key or 'contract.' in key or 'audit-' in key})
    infrastructure = {key: value for key, value in source.items() if key.startswith(('infra/', 'docs/operations/')) or key in {
        '.dockerignore', 'docker-compose.yml', '.env.example', 'scripts/backup.ts', 'scripts/backup-store.ts',
        'scripts/restore.ts', 'scripts/verify-backup.ts', 'scripts/v6-recovery-drill.ts'}}
    with tempfile.TemporaryDirectory(prefix='nfticket-v6-demo-') as temporary:
        groups = {
            'DEMO': select_demo(source, Path(temporary)),
            'SUBMISSION-SOURCE': source,
            'EVIDENCE': evidence,
            'REVIEW': {**source, **evidence},
            'INFRASTRUCTURE': infrastructure,
            'SMART-CONTRACT-AUDIT': contracts,
            'DEFENSE': defense,
        }
        scans = scan({**source, **evidence}, ROOT)
        require(scans['passed'], 'Secret scan flagged files: ' + json.dumps(scans['findings'], ensure_ascii=False))
        results = {}
        for group, files in groups.items():
            manifest = f'{group}_MANIFEST_V6.json'
            archive = target / f'NFTicket-{group}-V6.zip'
            summary = write_zip(files, archive, manifest)
            destinations = {'SUBMISSION-SOURCE': verification / 'source', 'DEMO': verification / 'demo'}
            destination = destinations.get(group, Path(temporary) / group)
            extract_verified(archive, destination, manifest)
            require(sha(archive.read_bytes()) == summary['sha256'], 'Archive changed during verification')
            results[group] = {**summary, 'crcAndManifest': 'PASS', 'extraction': 'PASS'}
    report = target / 'NFTicket-FINAL-HANDOFF-REPORT-V6.md'
    shutil.copyfile(ROOT / 'docs/MASTER_V6_FINAL_REPORT.md', report)
    sidecar = target / 'NFTicket-verification-V6.json'
    verify_runs = {}
    node = shutil.which('node')
    require(node is not None, 'Node is required for clean archive verification')
    logs = target / 'archive-verification'
    runner = verification / 'source/scripts/v6-evidence.mjs'
    for workspace, profiles in [('source', ('install', 'regression')), ('demo', ('install', 'build'))]:
        for profile in profiles:
            run_dir = logs / workspace / profile
            start = now()
            result = subprocess.run([node, str(runner), str(run_dir), profile], cwd=verification / workspace,
                                    check=False, timeout=1800)
            verify_runs[f'{workspace}-{profile}'] = {'startedAt': start, 'endedAt': now(), 'exitCode': result.returncode,
                'ledger': (run_dir / f'{profile}-commands.json').relative_to(target).as_posix()}
            if profile == 'install' and result.returncode != 0:
                break
    if verify_runs.get('demo-build', {}).get('exitCode') == 0:
        command = [node, '--dns-result-order=ipv4first', str(verification / 'source/scripts/verify-demo.mjs'), '--v2']
        log = logs / 'demo' / 'live-demo.log'
        start = now()
        with log.open('wb') as stream:
            result = subprocess.run(command, cwd=verification / 'demo', stdout=stream, stderr=subprocess.STDOUT,
                                    check=False, timeout=600)
        verify_runs['demo-live'] = {'command': command, 'startedAt': start, 'endedAt': now(), 'exitCode': result.returncode,
                                    'sha256': sha(log.read_bytes()), 'log': log.relative_to(target).as_posix()}
    verify_evidence = {file.relative_to(target).as_posix(): file for file in logs.rglob('*') if file.is_file()}
    verify_scan = scan(verify_evidence, verification / 'source')
    require(verify_scan['passed'], 'Archive verification log secret scan flagged files')
    save(sidecar, {'timestampUtc': now(), 'state': 'CANDIDATE', 'archiveVerification': results,
                   'sourceAndEvidenceSecretScan': scans, 'cleanSourceArchiveChecks': verify_runs,
                   'verificationLogScan': verify_scan})
    deliverables = {path.name: path for path in target.iterdir() if path.is_file()}
    deliverables.update(verify_evidence)
    sums = target / 'SHA256SUMS-V6.txt'
    sums.write_text(''.join(f'{sha(path.read_bytes())}  {name}\n' for name, path in sorted(deliverables.items())), encoding='ascii')
    deliverables[sums.name] = sums
    final = target / 'NFTicket-FINAL-HANDOFF-V6.zip'
    result = write_zip(deliverables, final, 'HANDOFF_MANIFEST_V6.json')
    # The aggregate contains nested ZIP files, so verify their bytes against the manifest directly.
    with zipfile.ZipFile(final) as archive:
        require(archive.testzip() is None, 'Aggregate CRC failed')
        require(set(archive.namelist()) == {*deliverables, result['manifest']}, 'Aggregate entries differ')
        require(all(sha(archive.read(name)) == sha(path.read_bytes()) for name, path in deliverables.items()), 'Aggregate checksum failed')
    (target / 'NFTicket-FINAL-HANDOFF-V6.zip.sha256').write_text(f"{result['sha256']}  {final.name}\n", encoding='ascii')
    print(json.dumps({'archive': result, 'verificationWorkspace': str(verification), 'state': 'CANDIDATE'}))
    if len(verify_runs) != 5 or any(result['exitCode'] != 0 for result in verify_runs.values()):
        sys.exit(1)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('target', type=Path)
    parser.add_argument('verification', type=Path)
    options = parser.parse_args()
    package(options.target.resolve(), options.verification.resolve())
