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


def package(target, verification, version='V6', final_v62=False):
    require(not final_v62 or version == 'V6.2', 'Final V6.2 requires --version V6.2')
    v631 = version == 'V6.3.1'
    v63 = version in {'V6.3', 'V6.3.1'}
    require(not target.exists() and not verification.exists(), 'Choose fresh output and verification directories')
    target.mkdir(parents=True)
    verification.mkdir(parents=True)
    source, _ = select_files()
    source.update(files_under(ROOT / 'infra', False))
    source.update(files_under(ROOT / 'tests', False))
    source['.dockerignore'] = ROOT / '.dockerignore'
    source['foundry.toml'] = ROOT / 'foundry.toml'
    report_name = 'MASTER_V6_FINAL_REPORT.md'
    evidence_directory = 'master-v6'
    if final_v62 or v63 or version in {'V6.1', 'V6.2'}:
        report_name = 'MASTER_V6_1_FINAL_REPORT.md' if version == 'V6.1' else 'MASTER_V6_2_CHECKPOINT.md'
        evidence_directory = 'master-v6.1' if version == 'V6.1' else 'master-v6.2'
        source.update(files_under(ROOT / '.github', False))
        for name in ['.gitattributes', 'RELEASE_FREEZE_V6_1.json']:
            source[name] = ROOT / name
    if final_v62:
        report_name = 'MASTER_V6_2_FINAL_REPORT.md'
        source['RELEASE_FREEZE_V6_2.json'] = ROOT / 'RELEASE_FREEZE_V6_2.json'
    if v63:
        report_name = 'MASTER_V6_3_1_FINAL_REPORT.md' if v631 else 'MASTER_V6_3_FINAL_REPORT.md'
        evidence_directory = 'master-v6.3.1' if v631 else 'master-v6.3'
        freeze_name = 'RELEASE_FREEZE_V6_3_1.json' if v631 else 'RELEASE_FREEZE_V6_3.json'
        source[freeze_name] = ROOT / freeze_name
    evidence_prefix = f'docs/evidence/{evidence_directory}'
    evidence = files_under(ROOT / evidence_prefix, True)
    if final_v62:
        evidence.update(files_under(ROOT / 'docs/evidence/master-v6.2-final', True))
    defense = {key: value for key, value in source.items() if key.startswith('docs/defense/') or key in {
        'docs/DEMO_README.md', 'docs/DEMO_SCRIPT.md', f'docs/{report_name}'}}
    contracts = {key: value for key, value in source.items() if key.startswith((
        'packages/contracts/', 'packages/shared/', 'docs/architecture/', 'docs/security/', 'tests/security/')) or key in {
        'package.json', 'package-lock.json', '.npmrc', 'tsconfig.base.json', 'scripts/sync-abi.ts',
        'apps/api/package.json', 'apps/web/package.json', 'foundry.toml'}}
    contracts.update({key: value for key, value in evidence.items() if key.startswith(f'{evidence_prefix}/security/')
                      or any(part in key for part in ('compiled-artifacts', 'contract.', 'audit-', '/slither', '/foundry', '/z3-'))})
    infrastructure = {key: value for key, value in source.items() if key.startswith(('infra/', 'docs/operations/')) or key in {
        '.dockerignore', 'docker-compose.yml', '.env.example', 'scripts/backup.ts', 'scripts/backup-store.ts',
        'scripts/restore.ts', 'scripts/verify-backup.ts', 'scripts/v6-recovery-drill.ts', 'scripts/backup-job.ts',
        'scripts/backup-lock.ts', 'scripts/backup-retention.ts', 'scripts/v62-scan-images.mjs', 'scripts/v62-replica-drill.ts'}}
    if final_v62 or v63:
        if final_v62:
            freeze_name = 'RELEASE_FREEZE_V6_2.json'
        infrastructure.update({key: value for key, value in source.items() if key.startswith(('apps/', 'packages/', 'scripts/'))
                               or key in {'package.json', 'package-lock.json', 'tsconfig.base.json', '.npmrc',
                                          freeze_name}})
        contracts[freeze_name] = source[freeze_name]
    with tempfile.TemporaryDirectory(prefix='nfticket-v6-demo-') as temporary:
        demo = select_demo(source, Path(temporary))
        if version == 'V6.1':
            for name in [report_name, 'MASTER_V6_FINAL_REPORT.md', 'MASTER_V6_1_TASKS.md']:
                demo[name] = source[f'docs/{name}']
        groups = {
            'DEMO': demo,
            'SUBMISSION-SOURCE': source,
            'EVIDENCE': evidence,
            'REVIEW': {**source, **evidence},
            'INFRASTRUCTURE': infrastructure,
            'SMART-CONTRACT-AUDIT': contracts,
            'DEFENSE': defense,
        }
        if final_v62:
            groups['FINANCIAL-GOVERNANCE-PROTOTYPE'] = {
                key: value for key, value in contracts.items()
                if key.startswith(('packages/', 'docs/architecture/')) or key in {
                    'package.json', 'package-lock.json', '.npmrc', 'tsconfig.base.json',
                    'apps/api/package.json', 'apps/web/package.json'}}
        scans = scan({**source, **evidence}, ROOT)
        require(scans['passed'], 'Secret scan flagged files: ' + json.dumps(scans['findings'], ensure_ascii=False))
        results = {}
        for group, files in groups.items():
            manifest = f'{group}_MANIFEST_{version}.json'
            archive = target / f'NFTicket-{group}-{version}.zip'
            summary = write_zip(files, archive, manifest)
            destinations = {'SUBMISSION-SOURCE': verification / 'source', 'DEMO': verification / 'demo'}
            if final_v62 or v63:
                destinations['INFRASTRUCTURE'] = verification / 'infrastructure'
            destination = destinations.get(group, Path(temporary) / group)
            extract_verified(archive, destination, manifest)
            require(sha(archive.read_bytes()) == summary['sha256'], 'Archive changed during verification')
            results[group] = {**summary, 'crcAndManifest': 'PASS', 'extraction': 'PASS'}
    checkpoint = version == 'V6.2' and not final_v62
    state = 'SANDBOX_ACCEPTANCE_PENDING' if v63 else 'REMEDIATION_CANDIDATE' if version == 'V6.2' else 'CANDIDATE'
    report_kind = 'CHECKPOINT' if checkpoint else 'FINAL-HANDOFF'
    report = target / f'NFTicket-{report_kind}-REPORT-{version}.md'
    shutil.copyfile(ROOT / f'docs/{report_name}', report)
    if v63:
        shutil.copyfile(source[freeze_name], target / freeze_name)
    sidecar = target / f'NFTicket-verification-{version}.json'
    verify_runs = {}
    node = shutil.which('node')
    require(node is not None, 'Node is required for clean archive verification')
    logs = target / 'archive-verification'
    runner = verification / 'source/scripts/v6-evidence.mjs'
    source_profiles = ('install', 'regression', 'deployment') if v63 or version in {'V6.1', 'V6.2'} else ('install', 'regression')
    for workspace, profiles in [('source', source_profiles), ('demo', ('install', 'build'))]:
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
        demo_version = '--v4' if v63 else '--v3' if final_v62 else '--v2'
        command = [node, '--dns-result-order=ipv4first', str(verification / 'source/scripts/verify-demo.mjs'), demo_version]
        log = logs / 'demo' / 'live-demo.log'
        start = now()
        with log.open('wb') as stream:
            result = subprocess.run(command, cwd=verification / 'demo', stdout=stream, stderr=subprocess.STDOUT,
                                    check=False, timeout=600)
        verify_runs['demo-live'] = {'command': command, 'startedAt': start, 'endedAt': now(), 'exitCode': result.returncode,
                                    'sha256': sha(log.read_bytes()), 'log': log.relative_to(target).as_posix()}
    infrastructure_checks = {}
    if final_v62 or v63:
        work = verification / 'infrastructure'
        for component in ('api', 'web'):
            command = ['docker', 'build', '--platform', 'linux/amd64', '-f', 'infra/Dockerfile', '--target', component,
                       '--tag', f'nfticket-v62-extracted:{component}', '.']
            log = logs / 'infrastructure' / f'{component}-build.log'
            log.parent.mkdir(parents=True, exist_ok=True)
            start = now()
            with log.open('wb') as stream:
                try:
                    code = subprocess.run(command, cwd=work, stdout=stream, stderr=subprocess.STDOUT, check=False, timeout=900).returncode
                except (OSError, subprocess.TimeoutExpired) as error:
                    stream.write((str(error) + '\n').encode())
                    code = None
            infrastructure_checks[component] = {'command': command, 'cwd': str(work), 'startedAt': start,
                                                'endedAt': now(), 'exitCode': code,
                                                'sha256': sha(log.read_bytes()), 'log': log.relative_to(target).as_posix()}
    verify_evidence = {file.relative_to(target).as_posix(): file for file in logs.rglob('*') if file.is_file()}
    verify_scan = scan(verify_evidence, verification / 'source')
    require(verify_scan['passed'], 'Archive verification log secret scan flagged files')
    complete = len(verify_runs) == len(source_profiles) + 3 and all(run['exitCode'] == 0 for run in verify_runs.values())
    for run in verify_runs.values():
        for key in ('ledger', 'log'):
            if key in run:
                require(run[key] in verify_evidence, 'Missing archive verification record: ' + run[key])
        if 'ledger' in run:
            raw = json.loads(verify_evidence[run['ledger']].read_text(encoding='utf-8'))
            for row in raw['results']:
                for log in row['logs'].values():
                    referenced = (Path(run['ledger']).parent / log['file']).as_posix()
                    require(referenced in verify_evidence and sha(verify_evidence[referenced].read_bytes()) == log['sha256'],
                            'Missing or changed archive verification log: ' + referenced)
    save(sidecar, {'timestampUtc': now(), 'state': state,
                   **({'releaseDecision': 'SANDBOX_ACCEPTANCE_PENDING' if v63 else 'PRODUCTION_HOLD',
                       'authorizesProduction': False} if final_v62 or v63 else {}),
                   'cleanArchiveVerification': 'PASS' if complete else 'FAIL',
                   **({'infrastructureRebuild': infrastructure_checks} if final_v62 or v63 else {}),
                   'archiveVerification': results,
                   'sourceAndEvidenceSecretScan': scans, 'cleanSourceArchiveChecks': verify_runs,
                   'verificationLogScan': verify_scan})
    deliverables = {path.name: path for path in target.iterdir() if path.is_file()}
    deliverables.update(verify_evidence)
    sums = target / f'SHA256SUMS-{version}.txt'
    sums.write_text(''.join(f'{sha(path.read_bytes())}  {name}\n' for name, path in sorted(deliverables.items())), encoding='ascii')
    deliverables[sums.name] = sums
    final = target / f'NFTicket-{report_kind}-{version}.zip'
    result = write_zip(deliverables, final, f'HANDOFF_MANIFEST_{version}.json')
    # The aggregate contains nested ZIP files, so verify their bytes against the manifest directly.
    with zipfile.ZipFile(final) as archive:
        require(archive.testzip() is None, 'Aggregate CRC failed')
        require(set(archive.namelist()) == {*deliverables, result['manifest']}, 'Aggregate entries differ')
        require(all(sha(archive.read(name)) == sha(path.read_bytes()) for name, path in deliverables.items()), 'Aggregate checksum failed')
    (target / f'{final.name}.sha256').write_text(f"{result['sha256']}  {final.name}\n", encoding='ascii')
    print(json.dumps({'archive': result, 'verificationWorkspace': str(verification), 'state': state}))
    if not complete or any(run['exitCode'] != 0 for run in infrastructure_checks.values()):
        sys.exit(1)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('target', type=Path)
    parser.add_argument('verification', type=Path)
    parser.add_argument('--version', choices=['V6', 'V6.1', 'V6.2', 'V6.3', 'V6.3.1'], default='V6')
    parser.add_argument('--final-v62', action='store_true')
    options = parser.parse_args()
    package(options.target.resolve(), options.verification.resolve(), options.version, options.final_v62)
