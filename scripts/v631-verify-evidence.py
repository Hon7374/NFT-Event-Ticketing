"""Validate current-candidate evidence and reject incomplete handoffs."""
from pathlib import Path, PurePosixPath
import argparse
import hashlib
import json


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def safe_file(base, relative):
    path = PurePosixPath(relative)
    require(not path.is_absolute() and str(path) == relative and "\\" not in relative and ":" not in relative
            and ".." not in path.parts and "." not in path.parts, "Invalid evidence path: " + relative)
    actual = base.joinpath(*path.parts)
    require(actual.is_file() and not actual.is_symlink() and actual.resolve().is_relative_to(base.resolve()),
            "Missing or unsafe evidence: " + str(actual))
    return actual


def check_file(base, path, expected, size=None):
    actual = safe_file(base, path).read_bytes()
    require(digest(actual) == expected, "Hash mismatch: " + path)
    require(size is None or len(actual) == size, "Size mismatch: " + path)
    return actual


def check_ledger(path, require_success=False, candidate=None):
    rows = read(path)
    rows = rows if isinstance(rows, list) else rows["results"]
    require(bool(rows), "Empty command ledger: " + str(path))
    used = set()
    for row in rows:
        for stream in ("stdout", "stderr"):
            log = row["logs"][stream]
            name = log["file"]
            require(len(PurePosixPath(name).parts) == 1 and name.casefold() not in used, "Duplicate or nested raw log: " + name)
            used.add(name.casefold())
            data = check_file(path.parent, name, log["sha256"], log.get("bytes"))
            if stream == "stdout" and require_success:
                require(bool(data.strip()), "Successful regression command has empty output: " + name)
        require("command" in row and "cwd" in row and "startedAt" in row and "endedAt" in row
                and row["durationMs"] >= 0 and row.get("exitCode") is not None, "Incomplete command ledger row")
        if require_success:
            require(row["exitCode"] == 0, "Regression failed: " + row["name"])
            require(row["source"]["canonicalCandidate"] == candidate, "Mixed candidate row: " + row["name"])
    return len(rows), len(used)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("evidence", type=Path)
    parser.add_argument("freeze", type=Path)
    parser.add_argument("--without-soak", action="store_true")
    args = parser.parse_args()
    root = Path.cwd()
    evidence, freeze = args.evidence.resolve(), read(args.freeze)
    verification = {key: freeze[key]["sha256"] for key in ("runtime", "dependencies", "harness", "infrastructure", "packaging")}
    verification["v4"] = freeze["contracts"]["EventTicketNFTV4"]["sourceSha256"]
    checked = {}
    for scope in ("runtime", "dependencies", "harness", "infrastructure", "packaging"):
        rows = freeze[scope]["files"]
        names = [row["path"] for row in rows]
        require(bool(names) and names == sorted(names) and len({name.casefold() for name in names}) == len(names),
                "Invalid input order or duplicate scope files: " + scope)
        canonical = "".join(row["path"] + "\0" + row["sha256"] + "\n" for row in rows).encode()
        require(digest(canonical) == freeze[scope]["sha256"], "Scope digest mismatch: " + scope)
        for row in rows:
            check_file(root, row["path"], row["sha256"])
        checked[scope] = len(rows)
    check_file(root, "packages/contracts/contracts/EventTicketNFTV4.sol", verification["v4"])
    regression = check_ledger(evidence / "regression-final/regression-commands.json", require_success=True, candidate=verification)
    require(regression[0] >= 12, "Missing regression commands")
    container = evidence / "container-images"
    image_ledgers = check_ledger(container / "commands.json")
    images = read(container / "summary.json")
    required_images = {"api", "web", "prometheus", "alertmanager", "grafana", "alert-receiver", "mongo", "local-build-and-hardhat"}
    require({row["name"] for row in images} == required_images, "Image inventory incomplete")
    for row in images:
        check_file(container, row["name"] + ".json", row["reportSha256"])
        check_file(container, row["name"] + ".cdx.json", row["sbomSha256"])
    image_scope = {"rawLogs": image_ledgers[1], "images": len(images),
                   "high": sum(row["high"] for row in images), "critical": sum(row["critical"] for row in images)}
    report = {"filesByScope": checked, "regression": regression, "container": image_scope}
    if not args.without_soak:
        soak = read(evidence / "final-performance/load-completion-soak.json")["rows"][0]
        require(soak["activeLoadMs"] >= 1_800_000 and len(soak["samples"]) > 0, "Missing full-duration active soak")
        require(soak["concurrency"] == 2 and len(soak["perEndpoint"]) > 1, "Unexpected soak shape")
        require(soak["errors"] == 0 and soak["reconciliationPassed"], "Soak correctness failed")
        report["soak"] = {"durationMs": soak["activeLoadMs"], "requests": len(soak["samples"]), "concurrency": soak["concurrency"]}
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
