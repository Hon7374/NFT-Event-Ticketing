"""Validate public references and execute the installed submission in isolated services."""
import json
import os
import posixpath
import re
import shutil
import subprocess
import time
import uuid
import xml.etree.ElementTree as ET
from pathlib import Path, PurePosixPath
from urllib.parse import unquote

from release import ROOT, now, read_json, require, sha
from release_security import validate_png


def check_documents(files):
    count = 0
    external = set()
    for name, path in files.items():
        if not name.endswith(".md") or name.startswith((".agents/", "docs/history/")):
            continue
        content = re.sub(r"^[ \t]*```[^\n]*\n.*?^[ \t]*```[ \t]*$", "", path.read_text(encoding="utf-8-sig"), flags=re.M | re.S)
        for raw in re.findall(r"!?\[[^\]\n]*\]\(([^)\n]+)\)", content):
            target = raw.strip().strip("<>")
            if target.startswith(("http://", "https://", "mailto:")):
                external.add(target)
                continue
            local, _, fragment = target.partition("#")
            rel = posixpath.normpath(posixpath.join(posixpath.dirname(name), unquote(local))) if local else name
            require(rel in files or any(n.startswith(rel + "/") for n in files), f"Broken link in {name}: {target}")
            if fragment and rel in files and rel.endswith(".md"):
                headings = re.findall(r"^#{1,6}\s+(.+)$", files[rel].read_text(encoding="utf-8-sig"), flags=re.M)
                anchors = {re.sub(r"[^\w -]", "", h.lower()).replace(" ", "-") for h in headings}
                require(unquote(fragment).lower() in anchors, f"Unknown heading in {name}: {target}")
            count += 1
    return {"localLinks": count, "externalUrls": sorted(external), "brokenLocalLinks": 0}


def check_evidence(files, ledger):
    def lookup(name):
        require(name in files, "Missing reference: " + name)
        return files[name]

    def entries(rows):
        for row in rows:
            data = lookup(row["path"]).read_bytes()
            require(len(data) == row["bytes"] and sha(data) == row["sha256"], "Indexed bytes differ: " + row["path"])
        return len(rows)

    old = read_json(lookup("docs/evidence/optimization/latest.json"))
    earlier_index = entries(read_json(lookup(old["evidenceIndex"]))["files"])
    for name, digest in old["historicalEvidence"].items():
        require(sha(lookup(name).read_bytes()) == digest, "Historical data changed: " + name)
    manual_index = read_json(lookup("docs/evidence/EVIDENCE_INDEX.json"))
    indexed_manual = entries(manual_index["files"])
    for case in manual_index["cases"]:
        for name in case["files"]:
            lookup(name)
    chain = read_json(lookup(manual_index["finalChainVerification"]))
    require(chain["passed"] and sorted(chain["statuses"]) == [0, 1], "Historical receipt record incomplete")
    manual = read_json(lookup("docs/evidence/manual-acceptance/results.json"))
    refs = 0
    for case in manual["cases"]:
        for field in ("screenshots", "receiptFiles"):
            for name in case.get(field, []):
                lookup("docs/evidence/manual-acceptance/" + name)
                refs += 1
    require(len(manual["cases"]) == 19 and manual["manualHumanSignoff"]["status"] == "NOT TESTED", "Unexpected historical case summary")
    current = entries(ledger["evidenceFiles"])
    rendered = read_json(lookup("docs/uml/render-result.json"))
    require(rendered["count"] == 10 and len(rendered["files"]) == 20, "Incomplete UML set")
    entries(rendered["files"])
    for item in rendered["files"]:
        name = item["path"]
        data = lookup(name).read_bytes()
        lookup("docs/uml/src/" + PurePosixPath(name).stem + ".puml")
        if name.endswith(".png"):
            validate_png(data)
        else:
            require(ET.fromstring(data).tag.endswith("}svg"), "Invalid SVG: " + name)
    return {"historicalManualIndexed": indexed_manual, "historicalOptimizationIndexed": earlier_index,
            "historicalFilesUnchanged": len(old["historicalEvidence"]), "historicalCaseReferences": refs,
            "currentIndexed": current, "umlSources": 10, "renderedImages": 20, "historicalReceiptStatuses": chain["statuses"]}


def run_from_archives(roots, output, report):
    node = shutil.which("node")
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
    require(node and npm, "Node and npm are required for --rebuild")
    env = {**os.environ, "NO_COLOR": "1", "FORCE_COLOR": "0", "PYTHONDONTWRITEBYTECODE": "1"}
    env.pop("PROJECT_ROOT", None)
    if (ROOT / ".cache/npm").is_dir():
        env.setdefault("npm_config_cache", str(ROOT / ".cache/npm"))
    env.setdefault("npm_config_prefer_offline", "true")
    mongo = ROOT / ".cache/mongodb/mongod-x64-win32-8.0.17.exe"
    if mongo.is_file():
        env.setdefault("MONGOMS_SYSTEM_BINARY", str(mongo))
    chrome_candidates = [
        Path(env["CHROME_PATH"]) if env.get("CHROME_PATH") else None,
        Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
        Path(r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"),
    ]
    chrome = next((candidate for candidate in chrome_candidates if candidate and candidate.is_file()), None)
    if chrome:
        env.setdefault("CHROME_PATH", str(chrome))
    logdir = output / "verification-logs" / uuid.uuid4().hex[:10]
    logdir.mkdir(parents=True)
    commands = [
        ("source", ["ci"]), ("source", ["run", "build"]), ("source", ["run", "typecheck"]),
        ("source", ["run", "lint"]), ("source", ["test"]), ("source", ["run", "demo:check:test"]),
        ("source", ["run", "test:release"]), ("source", ["run", "test:browser"]),
        ("source", ["run", "test:browser", "--", "--built"]),
        ("demo", ["ci"]), ("demo", ["run", "build"]), ("demo", ["run", "typecheck"]), ("demo", None),
    ]
    for i, (group, args) in enumerate(commands, 1):
        cwd = roots[group]
        started = now()
        clock = time.monotonic()
        if args is None:
            label = "node --dns-result-order=ipv4first --input-type=module - < scripts/verify-demo.mjs"
            argv = [node, "--dns-result-order=ipv4first", "--input-type=module", "-"]
            stdin = (roots["source"] / "scripts/verify-demo.mjs").read_bytes()
        else:
            label = "npm " + " ".join(args)
            argv, stdin = [npm, *args], None
        log = logdir / f"{i:02}-{group}.log"
        with log.open("wb") as stream:
            result = subprocess.run(argv, cwd=cwd, input=stdin, env=env, stdout=stream, stderr=subprocess.STDOUT, timeout=900)
        data = log.read_bytes()
        row = {"sourceManifestSha256": report["archives"][group]["manifestSha256"], "environmentScope": "Independent archive extraction; isolated local services", "group": group, "command": label, "cwd": str(cwd), "startedAt": started, "endedAt": now(),
               "seconds": round(time.monotonic() - clock, 2), "exitCode": result.returncode,
               "status": "PASS" if result.returncode == 0 else "FAIL", "log": log.relative_to(output).as_posix(), "logSha256": sha(data)}
        if args is None and result.returncode == 0:
            row["observed"] = json.loads(data.decode("utf-8").strip().splitlines()[-1])
        report["commands"].append(row)
        print(f"{group} | {label} | exit {result.returncode} | {row['seconds']} s", flush=True)
        require(result.returncode == 0, f"Failed {label}; see {log}")
