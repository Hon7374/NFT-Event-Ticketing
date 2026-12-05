"""Build the runnable demo, full submission and matching evidence archives."""
import argparse
import json
import shutil
import subprocess
import tempfile
import uuid
from pathlib import Path

from release import ROOT, extract_verified, now, read_json, require, save, select_files, sha, write_zip
from release_security import scan
from handoff_check import check_documents, check_evidence, run_from_archives

BUNDLES = {
    "review": ("NFTicket-REVIEW-V4.zip", "REVIEW_MANIFEST.json"),
    "source": ("NFTicket-SUBMISSION-SOURCE-V4.zip", "SUBMISSION_MANIFEST.json"),
    "evidence": ("NFTicket-EVIDENCE-V4.zip", "EVIDENCE_MANIFEST.json"),
    "demo": ("NFTicket-DEMO-V4.zip", "DEMO_MANIFEST.json"),
}
DEMO_SCRIPTS = {
    "package.json": "chain compile deploy deploy:v2 deploy:v3 deploy:sepolia seed grant mongo dev dev:api dev:web demo:check demo build typecheck",
    "apps/api/package.json": "dev start build typecheck",
    "apps/web/package.json": "dev build preview typecheck",
    "packages/contracts/package.json": "compile node deploy deploy:v2 deploy:v3 deploy:sepolia typecheck",
}
DEMO_FILES = set("""
.env.example .gitignore .npmrc docker-compose.yml package-lock.json tsconfig.base.json
apps/api/.env.example apps/api/tsconfig.json apps/api/tsup.config.ts
apps/web/.env.example apps/web/index.html apps/web/tsconfig.json apps/web/vite.config.ts
packages/contracts/contracts/EventTicketNFT.sol packages/contracts/contracts/EventTicketNFTV2.sol packages/contracts/contracts/EventTicketNFTV3.sol packages/contracts/hardhat.config.cjs
packages/contracts/scripts/deploy.ts packages/contracts/scripts/deploy-v2.ts packages/contracts/scripts/deploy-v3.ts packages/contracts/scripts/hardhat-cli.cjs
packages/contracts/tsconfig.json packages/contracts/test-rpc.ts packages/shared/package.json packages/shared/tsconfig.json
scripts/demo-preflight.mjs scripts/demo.mjs scripts/grant-organizer.ts scripts/local.ts scripts/mongo.ts
scripts/seed.ts scripts/sync-abi.ts scripts/tsconfig.json
""".split())
LEDGER = "docs/evidence/master-v4/latest.json"


def select_demo(source, staging):
    files = {name: source[name] for name in DEMO_FILES}
    v4 = "packages/contracts/contracts/EventTicketNFTV4.sol" in source
    if v4:
        names = ["packages/contracts/contracts/EventTicketNFTV4.sol",
                 "packages/contracts/contracts/prototype/EventTicketDisputePrototype.sol",
                 "packages/contracts/scripts/deploy-v4.ts", "packages/contracts/scripts/local-safe.ts",
                 "packages/contracts/scripts/require-local-deployment.ts"]
        files.update({name: source[name] for name in names})
    local_startup = "scripts/start-local.mjs" in source
    if local_startup:
        for script in ("scripts/start-local.mjs", "scripts/start-lock.mjs"):
            if script in source:
                files[script] = source[script]
    files.update({name: path for name, path in source.items() if name.startswith(
        ("apps/api/src/", "apps/web/src/", "apps/web/public/", "packages/shared/src/"))})
    for name, keep in DEMO_SCRIPTS.items():
        manifest = read_json(source[name])
        keys = keep.split()
        if v4 and name in {"package.json", "packages/contracts/package.json"}:
            keys = ["deploy:v4" if key == "deploy:sepolia" else key for key in keys]
        if local_startup and name == "package.json":
            keys.append("start:local")
        manifest["scripts"] = {key: manifest["scripts"][key] for key in keys}
        save(staging / name, manifest)
        files[name] = staging / name
    files["README.md"] = source["docs/DEMO_V6_3.md" if v4 else "docs/DEMO_README.md"]
    return files


def test_gate(source, evidence):
    ledger = read_json(evidence[LEDGER])
    required = {"install", "compile", "typecheck", "lint", "contract", "api", "frontend", "browser-dev",
                "browser-built", "build", "preflight-unit", "release-unit", "demo", "aggregate", "integration", "audit-prod"}
    require(set(ledger["testedFiles"]) == {n for n in source if not n.startswith("docs/")
            and n not in {"README.md", "TASKS.md"}}, "Incomplete source fingerprint")
    for name, digest in ledger["testedFiles"].items():
        require(sha(source[name].read_bytes()) == digest, "Changed since validation: " + name)
    latest = {}
    source_hash = sha(json.dumps(ledger["testedFiles"], sort_keys=True, indent=2).encode())
    for ref in ledger["commandLedgers"]:
        manifest_name = (Path(ref).parent / "source-manifest.json").as_posix()
        require(sha(evidence[manifest_name].read_bytes()) == source_hash, "Command source manifest differs: " + ref)
        for row in read_json(evidence[ref]):
            require(row.get("sourceManifestSha256") == source_hash, "Wrong source for command: " + row["id"])
            log = str(Path(ref).parent.joinpath(row["log"]).as_posix())
            require(sha(evidence[log].read_bytes()) == row["logSha256"], "Log fingerprint: " + log)
            latest[row["id"]] = row
    incomplete = {name for name in required if name not in latest or
                  latest[name]["status"] != "PASS" or latest[name]["exitCode"] != 0}
    require(not incomplete, "Required checks missing or failed: " + ", ".join(sorted(incomplete)))
    return ledger


def pack(target):
    source, evidence = select_files()
    test_gate(source, evidence)
    require(not target.exists(), "Choose a new output directory for this release: " + str(target))
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target.parent, prefix=".nfticket-stage-") as scratch:
        stage = Path(scratch).resolve()
        require(stage.parent == target.parent, "Unexpected staging root")
        output = stage / "archives"
        output.mkdir()
        groups = {"review": {**source, **evidence}, "source": source, "evidence": evidence, "demo": select_demo(source, stage / "demo-config")}
        summaries = {}
        for group, (name, manifest) in BUNDLES.items():
            summaries[group] = write_zip(groups[group], output / name, manifest)
        save(output / "NFTicket-archives.json", summaries)
        # Publish the completed fresh release tree without depending on a
        # directory rename that may be denied by Windows file handling.
        shutil.copytree(output, target)
    return summaries


def verify(target, rebuild, ocr, work_dir=None):
    roots = {}
    if work_dir:
        work_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="nft-verify-", dir=work_dir, ignore_cleanup_errors=True) as scratch:
        scratch = Path(scratch).resolve()
        require(scratch.parent == (work_dir or Path(tempfile.gettempdir())).resolve(), "Unexpected verification root")
        report = {"startedAt": now(), "status": "RUNNING", "archives": {}, "commands": [], "rebuild": rebuild}
        ref = read_json(target / "NFTicket-archives.json")
        public = {}
        paths_in_full_release = set()
        try:
            for group, (name, manifest) in BUNDLES.items():
                archive = target / name
                roots[group] = scratch / group
                result = extract_verified(archive, roots[group], manifest, paths_in_full_release if group in {"source", "evidence"} else None)
                result.update(file=name, bytes=archive.stat().st_size, sha256=sha(archive.read_bytes()), manifest=manifest,
                              manifestSha256=sha((roots[group] / manifest).read_bytes()))
                for field in ("file", "bytes", "sha256", "manifest", "manifestSha256", "files", "entries"):
                    require(result[field] == ref[group][field], group + " archive receipt mismatch: " + field)
                report["archives"][group] = result
                if group in {"source", "evidence"}:
                    for item in read_json(roots[group] / manifest):
                        public[item["path"]] = roots[group] / item["path"]
            ledger = test_gate({n: p for n, p in public.items() if p.is_relative_to(roots["source"])},
                               {n: p for n, p in public.items() if p.is_relative_to(roots["evidence"])})
            review_manifest = read_json(roots["review"] / BUNDLES["review"][1])
            require({r["path"] for r in review_manifest} == set(public), "Review missing source or evidence")
            for row in review_manifest:
                require(sha(public[row["path"]].read_bytes()) == row["sha256"], "Review divergence: " + row["path"])
            report["review"] = {"sourceAndEvidenceFiles": len(public), "allPathsAndHashesMatch": True}
            report["submissionReadiness"] = ledger["gates"]
            report["evidence"] = check_evidence(public, ledger)
            report["documentation"] = check_documents(public)
            demo_files = {item["path"]: roots["demo"] / item["path"] for item in read_json(roots["demo"] / BUNDLES["demo"][1])}
            expected_demo = select_demo({n: p for n, p in public.items() if p.is_relative_to(roots["source"])}, scratch / "expected-demo")
            require(demo_files.keys() == expected_demo.keys(), "Unexpected demo payload")
            for name, path in demo_files.items():
                require(path.read_bytes() == expected_demo[name].read_bytes(), "Demo/source divergence: " + name)
            report["demoDocumentation"] = check_documents(demo_files)
            # Unchanged runtime files shared by the demo and full source were compared byte for byte.
            scan_files = dict(public)
            for name in [*DEMO_SCRIPTS, "README.md"]:
                scan_files["DEMO/" + name] = demo_files[name]
            report["security"] = scan(scan_files, ROOT, ocr=ocr)
            require(report["security"]["passed"] and report["security"]["englishBIP39ChecksumScanned"],
                    "Public file scan failed: " + str(report["security"]["findings"]))
            if rebuild:
                run_from_archives(roots, target, report)
            for group, result in report["archives"].items():
                require(sha((target / result["file"]).read_bytes()) == result["sha256"], group + " ZIP changed during verification")
            report.update(status="PASS", humanSignoff="NOT TESTED", historicalDeviceCases=19, deviceRerun="NOT TESTED")
        except (OSError, ValueError, KeyError, subprocess.SubprocessError) as err:
            report.update(status="FAIL", error=str(err))
            raise
        finally:
            report["endedAt"] = now()
            save(target / "NFTicket-verification.json", report)
            if report["status"] == "PASS":
                acceptance = {
                    "schemaVersion": 1,
                    "generatedAt": report["endedAt"],
                    "releaseDirectory": target.name,
                    "archives": report["archives"],
                    "submissionReadiness": report["submissionReadiness"],
                    "technicalVerification": {
                        "status": "PASS",
                        "cleanExtraction": True,
                        "manifestAndCrc": "PASS",
                        "securityScan": report["security"],
                        "sourceAndDemoRebuild": "PASS" if rebuild else "NOT RUN",
                        "commands": report["commands"],
                    },
                    "historicalDeviceAcceptance": {
                        "cases": 19,
                        "historicalRecord": "docs/evidence/manual-acceptance/results.json",
                        "restorationRerun": "NOT TESTED",
                        "metamaskExtension": "NOT TESTED",
                        "physicalCamera": "NOT TESTED",
                    },
                    "humanSignoff": "NOT TESTED",
                }
                save(target / "NFTicket-acceptance.json", acceptance)
                lines = [
                    "# NFTicket final handoff",
                    "",
                    f"Verified: {report['endedAt']} (UTC). Status: **{report['status']}**.",
                    "",
                    f"V4 submission decision: **{ledger['gates']['decision']}**. See docs/MASTER_V4_FINAL_REPORT.md for gate details.",
                    "",
                    "| Archive | Files | Bytes | SHA-256 |",
                    "| --- | ---: | ---: | --- |",
                ]
                for group, item in report["archives"].items():
                    lines.append(f"| {item['file']} | {item['files']} | {item['bytes']} | `{item['sha256']}` |")
                lines += [
                    "",
                    "All archives passed independent extraction, CRC, safe-path, duplicate, exact-manifest and per-file SHA-256 checks.",
                    "Clean install and rebuild from SOURCE and DEMO: " + ("PASS." if rebuild else "NOT TESTED."),
                    "",
                    f"Security scan: {report['security']['textFiles']} text files, {report['security']['pngValidated']} valid PNG files, {report['security']['pngOCRScanned']} OCR scans; no findings. Scanner limits are recorded in NFTicket-verification.json.",
                    "",
                    "Historical manual-device records are retained. MetaMask Extension, physical camera and independent two-person signoff were not rerun and remain **NOT TESTED**.",
                    "",
                    "Machine-readable package receipts and current archive hashes are in NFTicket-archives.json, NFTicket-acceptance.json and NFTicket-verification.json.",
                    "",
                ]
                (target / "NFTicket-FINAL-HANDOFF-REPORT.md").write_text("\n".join(lines), encoding="utf-8")
                checksum_names = [
                    BUNDLES[group][0] for group in BUNDLES
                ] + [
                    "NFTicket-archives.json", "NFTicket-acceptance.json", "NFTicket-verification.json",
                    "NFTicket-FINAL-HANDOFF-REPORT.md",
                ]
                (target / "SHA256SUMS.txt").write_text(
                    "".join(f"{sha((target / name).read_bytes())}  {name}\n" for name in checksum_names),
                    encoding="utf-8",
                )
        return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["pack", "verify"])
    parser.add_argument("--output", type=Path, help="Release directory containing the three ZIPs")
    parser.add_argument("--work", type=Path, help="Parent directory for independent temporary extractions")
    parser.add_argument("--rebuild", action="store_true", help="Install and exercise independently extracted SOURCE and DEMO")
    parser.add_argument("--ocr", action="store_true", help="Inspect PNGs using local Tesseract")
    args = parser.parse_args()
    default = ROOT / "dist-submission"
    pointer = default / "master-v4-latest.json"
    if args.output:
        target = args.output.resolve()
    elif args.action == "pack":
        target = default / ("master-v4-" + uuid.uuid4().hex[:12])
    else:
        target = (default / read_json(pointer)["directory"]).resolve()
        require(target.parent == default, "Invalid release pointer")
    if args.action == "pack":
        pack(target)
    report = verify(target, args.rebuild, args.ocr, args.work.resolve() if args.work else None)
    if args.action == "pack" and not args.output:
        save(pointer, {"directory": target.name})
    print(json.dumps({"status": report["status"], "output": str(target), "archives": report["archives"],
                      "rebuild": report["rebuild"]}, ensure_ascii=True))


if __name__ == "__main__":
    main()
