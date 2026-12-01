from pathlib import Path
import hashlib
import json
import tempfile
import unittest
import zipfile

from release import extract_verified, permitted, safe_name, select_files
from handoff import LEDGER, select_demo, test_gate
from handoff_check import check_documents


class ReleaseSafety(unittest.TestCase):
    def test_latest_failure_blocks_release_after_a_passing_run(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            output = root / 'test.log'
            output.write_bytes(b'test output')
            digest = hashlib.sha256(output.read_bytes()).hexdigest()
            ids = 'install compile typecheck lint contract api frontend browser-dev browser-built build preflight-unit release-unit demo'.split()
            rows = [dict(id=name, status='PASS', exitCode=0, log='test.log', logSha256=digest) for name in ids]
            source_manifest = root / 'source-manifest.json'
            source_manifest.write_bytes(b'{}')
            for row in rows:
                row['sourceManifestSha256'] = hashlib.sha256(b'{}').hexdigest()
            rows.append(dict(rows[-1], status='FAIL', exitCode=1))
            results = root / 'commands.json'
            results.write_text(json.dumps(rows))
            ledger = root / 'latest.json'
            ledger.write_text(json.dumps(dict(testedFiles={}, commandLedgers=['commands.json'])))
            with self.assertRaisesRegex(ValueError, 'demo'):
                test_gate({}, {LEDGER: ledger, 'commands.json': results, 'test.log': output, 'source-manifest.json': source_manifest})

    def test_rejects_a_log_from_a_different_source_even_with_the_right_log_digest(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root/'source-manifest.json').write_bytes(b'{}')
            (root/'run.log').write_bytes(b'ok')
            (root/'commands.json').write_text(json.dumps([dict(id='build', sourceManifestSha256='wrong',
                log='run.log', logSha256=hashlib.sha256(b'ok').hexdigest(), status='PASS', exitCode=0)]))
            ledger = root/'ledger.json'
            ledger.write_text(json.dumps(dict(testedFiles={}, commandLedgers=['commands.json'])))
            files = {f.name: f for f in root.iterdir()}
            files[LEDGER] = ledger
            with self.assertRaisesRegex(ValueError, 'Wrong source for command'):
                test_gate({}, files)

    def test_demo_retains_deployable_sources_and_only_resolvable_scripts(self):
        source, evidence = select_files()
        with tempfile.TemporaryDirectory() as tmp:
            files = select_demo(source, Path(tmp))
            self.assertFalse(files.keys() & evidence.keys())
            self.assertIn('packages/contracts/contracts/EventTicketNFT.sol', files)
            self.assertIn('packages/shared/src/abi.ts', files)
            self.assertEqual(files['package-lock.json'], source['package-lock.json'])
            self.assertFalse(any('/test/' in name or name.startswith('docs/') for name in files))
            for key in ('build', 'deploy', 'seed', 'demo:check'):
                self.assertIn(key, json.loads(files['package.json'].read_text(encoding='utf-8'))['scripts'])

    def test_missing_cross_bundle_document_target_is_reported(self):
        with tempfile.TemporaryDirectory() as tmp:
            entry = Path(tmp) / 'index.md'
            entry.write_text('[log](evidence/current.log)', encoding='utf-8')
            with self.assertRaisesRegex(ValueError, 'Broken link'):
                check_documents({'docs/index.md': entry})
            result = check_documents({'docs/index.md': entry, 'docs/evidence/current.log': entry})
            self.assertEqual(result['localLinks'], 1)

    def test_rejects_escape_paths_and_private_runtime_names(self):
        for name in ['../outside', '/absolute', 'C:/absolute', 'a\\b', 'a/./b', 'a//b', 'CON.txt', 'a/filename.']:
            self.assertFalse(safe_name(name))
        for name in ['.local/credentials.private.json', 'apps/web/.env', 'node_modules/lib/index.js']:
            self.assertFalse(permitted(name))
        self.assertTrue(permitted('.env.example'))

    def test_zip_slip_is_rejected_before_any_extraction(self):
        with tempfile.TemporaryDirectory(prefix='nfticket-release-test-') as directory:
            root = Path(directory)
            self.assertTrue(root.resolve().is_relative_to(Path(tempfile.gettempdir()).resolve()))
            with zipfile.ZipFile(root / 'attack.zip', 'w') as archive:
                archive.writestr('../outside', 'unsafe')
                archive.writestr('SUBMISSION_MANIFEST.json', '[]')
            with self.assertRaises(ValueError):
                extract_verified(root / 'attack.zip', root / 'extracted', 'SUBMISSION_MANIFEST.json')
            self.assertFalse((root / 'outside').exists())

    def test_modified_payload_cannot_match_its_manifest(self):
        with tempfile.TemporaryDirectory(prefix='nfticket-release-test-') as directory:
            root = Path(directory)
            self.assertTrue(root.resolve().is_relative_to(Path(tempfile.gettempdir()).resolve()))
            manifest = [{'path': 'source.ts', 'bytes': 4, 'sha256': hashlib.sha256(b'good').hexdigest()}]
            with zipfile.ZipFile(root / 'changed.zip', 'w') as archive:
                archive.writestr('source.ts', b'evil')
                archive.writestr('SUBMISSION_MANIFEST.json', json.dumps(manifest))
            with self.assertRaises(ValueError):
                extract_verified(root / 'changed.zip', root / 'extracted', 'SUBMISSION_MANIFEST.json')


if __name__ == '__main__':
    unittest.main()
