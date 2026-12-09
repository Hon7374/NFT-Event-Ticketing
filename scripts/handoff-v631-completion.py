"""Prepare executable archives, then seal the verified V6.3.1 academic bundle."""
from pathlib import Path
import argparse
import os
import shutil
import subprocess
import zipfile

from handoff import select_demo
from release import ROOT, extract_verified, now, read_json, require, save, select_files, sha, write_zip
from release_security import scan


VERSION = "V6.3.1"
EVIDENCE = ROOT / "docs/evidence/v6.3.1-completion"
FREEZE = "RELEASE_FREEZE_V6_3_1.json"
REPORT = "docs/MASTER_V6_3_1_FINAL_REPORT.md"
FINAL = f"NFTicket-FINAL-HANDOFF-{VERSION}-COMPLETED.zip"
FROZEN_DOCS = {REPORT, "docs/LECTURER_REVIEW_REMEDIATION_V6_3_1.md",
               "docs/REAL_LOCAL_ACCEPTANCE_V6_3_1.md", "docs/V6_3_1_FINAL_COMPLETION_TASKS.md",
               "docs/ACADEMIC_LIMITATIONS_V6_3_1.md"}


def files_under(path, suffixes=None):
    from release import permitted
    return {item.relative_to(ROOT).as_posix(): item for item in path.rglob("*")
            if item.is_file() and not item.is_symlink() and permitted(item.relative_to(ROOT).as_posix())
            and not {"secrets", "run-config", "archives"} & set(item.relative_to(path).parts)
            and (suffixes is None or item.suffix.lower() in suffixes)}


def check_paths(files):
    require(all(path.is_file() and not path.is_symlink() for path in files.values()), "Archive file is unavailable or unsafe")


def pack(groups, folder):
    group = {}
    for label, files in groups.items():
        check_paths(files)
        name = f"NFTicket-{label}-{VERSION}.zip"
        manifest = f"{label}_MANIFEST_{VERSION}.json"
        group[label] = write_zip(files, folder / name, manifest)
    return group


def prepare(directory, candidate):
    directory.mkdir()
    archives = directory / "archives"
    extracted = directory / "extracted"
    verify = directory / "verification"
    for folder in (archives, extracted, verify):
        folder.mkdir()
    source, _ = select_files()
    for path in FROZEN_DOCS:
        source.pop(path, None)
    # Reports and runtime checks have different freeze points. Reviewer-facing
    # reports are joined only after the runtime evidence has closed.
    source.update(files_under(ROOT / "infra"))
    source.update(files_under(ROOT / "tests"))
    source.update(files_under(ROOT / ".github"))
    for name in (".gitattributes", ".dockerignore", "foundry.toml"):
        source[name] = ROOT / name
    source["CANDIDATE_V6_3_1.json"] = candidate
    definition = read_json(candidate)
    for name in ("runtime", "dependencies", "harness", "infrastructure", "packaging"):
        for row in definition[name]["files"]:
            item = source.get(row["path"])
            require(item and sha(item.read_bytes()) == row["sha256"], "Exact archive candidate differs: " + row["path"])
    infra = {name: path for name, path in source.items()
             if name.startswith(("apps/", "packages/", "scripts/", "infra/", "docs/operations/")) or
             name in {".env.example", ".dockerignore", ".npmrc", "package.json", "package-lock.json", "tsconfig.base.json"}}
    demo_dir = directory / "demo-template"
    demo_dir.mkdir()
    demo = select_demo(source, demo_dir)
    security = scan(source, ROOT)
    require(security["passed"], "Executable candidate secret scan: " + str(security["findings"]))
    records = pack({"SUBMISSION-SOURCE": source, "DEMO": demo, "INFRASTRUCTURE": infra}, archives)
    work = {}
    for label, entry in records.items():
        work[label] = extracted / label
        extract_verified(archives / entry["file"], work[label], entry["manifest"])
    node = shutil.which("node")
    require(node, "Node is required")
    npm = str(Path(node).parent / "node_modules/npm/bin/npm-cli.js")
    runner = work["SUBMISSION-SOURCE"] / "scripts/v6-evidence.mjs"
    env = {**os.environ}
    env.pop("NFTICKET_CANDIDATE_RECORD", None)
    checks = []

    def run(name, cmd, path, variables=env, duration=1500):
        started = now()
        stdout, stderr = (verify / (name + "." + stream + ".log") for stream in ("stdout", "stderr"))
        with stdout.open("wb") as out, stderr.open("wb") as err:
            process = subprocess.run(cmd, cwd=path, env=variables, stdout=out, stderr=err,
                                     check=False, timeout=duration)
        checks.append({"name": name, "command": cmd, "cwd": str(path), "start": started, "end": now(),
                       "exit": process.returncode,
                       "logs": {stream: {"file": p.name, "sha256": sha(p.read_bytes()), "bytes": p.stat().st_size}
                                for stream, p in (("stdout", stdout), ("stderr", stderr))}})
        save(verify / "clean-checks.json", checks)
        print(f"{name}: {process.returncode}", flush=True)
        require(process.returncode == 0, "Executable archive check failed: " + name)

    source_root, demo_root, infra_root = (work[name] for name in ("SUBMISSION-SOURCE","DEMO","INFRASTRUCTURE"))
    run("source-install", [node, str(runner), str(verify / "source-install"), "install"], source_root)
    run("source-bootstrap-compile", [node, npm, "run", "compile"], source_root)
    exact = {**env, "NFTICKET_CANDIDATE_RECORD": str(source_root / "CANDIDATE_V6_3_1.json")}
    run("source-regression", [node, str(runner), str(EVIDENCE / "regression-final"), "regression"], source_root, exact)
    run("source-deploy", [node, str(runner), str(verify / "source-deployment"), "deployment"], source_root)
    run("demo-install", [node, str(runner), str(verify / "demo-install"), "install"], demo_root)
    run("demo-build", [node, str(runner), str(verify / "demo-build"), "build"], demo_root)
    run("demo-live", [node, "--dns-result-order=ipv4first", str(source_root / "scripts/verify-demo.mjs"), "--v4"], demo_root)
    for image in ("api", "web"):
        run("infrastructure-" + image,
            ["docker", "build", "--platform", "linux/amd64", "-f", "infra/Dockerfile", "--target", image,
             "--tag", "nfticket-v631-exact:" + image, "."], infra_root)
    save(directory / "ready.json", {"candidateSha256": sha(candidate.read_bytes()), "archiveVerification": records,
        "checks": checks, "scope": "clean SOURCE/DEMO extraction and local runtime, exact infrastructure builds",
        "cleanArchiveVerification": "PASS"})


def seal(directory, candidate, target):
    verified = read_json(directory / "ready.json")
    require(verified["candidateSha256"] == sha(candidate.read_bytes()), "Prepared archive candidate changed")
    subprocess.run(["python", "scripts/v631-verify-evidence.py", str(EVIDENCE), str(candidate)], cwd=ROOT, check=True)
    archives = directory / "archives"
    target.mkdir()
    checks = target / "archive-verification"
    shutil.copytree(directory / "verification", checks)
    previous = files_under(ROOT / "docs/evidence/master-v6.3.1", {".log", ".txt", ".json", ".png", ".md", ".csv"})
    evidence = {**previous, **files_under(EVIDENCE, {".log", ".txt", ".json", ".png", ".md", ".csv"})}
    docs = {name: ROOT / name for name in FROZEN_DOCS}
    package_input = {**docs, **evidence}
    result = scan(package_input, ROOT, ocr=True)
    require(result["passed"], "Final evidence secret scan findings: " + str(result["findings"]))
    state = read_json(ROOT / FREEZE)
    require(state["runtime"]["sha256"] == read_json(candidate)["runtime"]["sha256"], "Release freeze points at another runtime")
    archive_records = verified["archiveVerification"]
    for entry in archive_records.values():
        original = archives / entry["file"]
        require(sha(original.read_bytes()) == entry["sha256"], "Prepared ZIP differs: " + entry["file"])
        shutil.copyfile(original, target / entry["file"])
    source_docs, _ = select_files()
    defense = {name: path for name, path in source_docs.items() if name.startswith(("docs/defense/", "docs/architecture/"))
               and path.suffix.lower() != ".html"}
    contract_audit = {name: path for name, path in source_docs.items() if name.startswith(("packages/contracts/", "docs/security/"))}
    contract_audit.update(files_under(ROOT / "tests/security"))
    audit_evidence = {name: path for name, path in evidence.items()
                      if Path(name).name.startswith(("forge-", "v4-contract", "slither", "halmos", "foundry"))}
    seal_files = {FREEZE: ROOT / FREEZE}
    groups = {"EVIDENCE": evidence, "REVIEW": {**docs, **evidence, **defense, **seal_files},
              "SMART-CONTRACT-AUDIT": {**contract_audit, **audit_evidence, **seal_files}, "DEFENSE": {**docs, **defense, **seal_files}}
    archive_records.update(pack(groups, target))
    for label, entry in archive_records.items():
        extract_verified(target / entry["file"], directory / "sealed-check" / label, entry["manifest"])
    report_path = target / f"NFTicket-FINAL-HANDOFF-REPORT-{VERSION}-COMPLETED.md"
    shutil.copyfile(ROOT / REPORT, report_path)
    shutil.copyfile(ROOT / FREEZE, target / FREEZE)
    sidecar = target / f"NFTicket-verification-{VERSION}-COMPLETED.json"
    save(sidecar, {**verified, "archiveVerification": archive_records, "state": state["releaseDecision"],
                   "manifestAndCrc": "PASS", "latestEvidenceScan": result, "sealedAtUtc": now()})
    all_files = {path.relative_to(target).as_posix(): path for path in target.rglob("*") if path.is_file()}
    sums = target / f"SHA256SUMS-{VERSION}-COMPLETED.txt"
    sums.write_text("".join(f"{sha(path.read_bytes())}  {name}\n" for name, path in sorted(all_files.items())), encoding="ascii")
    all_files[sums.name] = sums
    manifest_name = f"HANDOFF_MANIFEST_{VERSION}_COMPLETED.json"
    aggregate = write_zip(all_files, target / FINAL, manifest_name)
    extract_verified(target / FINAL, directory / "sealed-check/final", manifest_name,
                     nested_archives={entry["file"] for entry in archive_records.values()})
    (target / (FINAL + ".sha256")).write_text(f"{aggregate['sha256']}  {FINAL}\n", encoding="ascii")
    print(aggregate, flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=("prepare", "seal"))
    parser.add_argument("stage", type=Path)
    parser.add_argument("candidate", type=Path)
    parser.add_argument("--target", type=Path)
    args = parser.parse_args()
    stage, candidate = args.stage.resolve(), args.candidate.resolve()
    if args.mode == "prepare":
        prepare(stage, candidate)
    else:
        require(args.target, "Sealing needs an output directory.")
        seal(stage, candidate, args.target.resolve())


if __name__ == "__main__":
    main()
