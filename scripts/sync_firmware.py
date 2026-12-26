#!/usr/bin/env python3
"""Copy public paretoamp factory .bin files into _site/firmware/<tag>/."""
from __future__ import annotations

import hashlib
import json
import subprocess
import sys
from pathlib import Path

REPO = "geelenaudio/paretoamp"
API = f"https://api.github.com/repos/{REPO}/releases?per_page=30"
EXPECTED_SLUGS = (
    "amped-esp32",
    "amped-esp32-4mb",
    "louder-esp32",
    "amped-esp32s3",
    "amped-esp32s3-n16r8",
    "louder-esp32s3",
)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def parse_sums(text: str) -> dict[str, str]:
    sums: dict[str, str] = {}
    for raw in text.splitlines():
        parts = raw.split()
        if len(parts) >= 2:
            sums[parts[-1]] = parts[0]
    return sums


def main() -> int:
    dest_root = Path(sys.argv[1] if len(sys.argv) > 1 else "_site/firmware")
    dest_root.mkdir(parents=True, exist_ok=True)
    raw = subprocess.check_output(
        ["curl", "-fsSL", "-H", "Accept: application/vnd.github+json", API]
    )
    releases = json.loads(raw)
    copied = 0
    for rel in releases:
        if rel.get("draft"):
            continue
        tag = rel.get("tag_name") or ""
        assets = [
            a
            for a in rel.get("assets") or []
            if a.get("name", "").startswith("pareto-amp-") and a["name"].endswith(".bin")
        ]
        if not tag or not assets:
            continue
        dest = dest_root / tag
        dest.mkdir(parents=True, exist_ok=True)
        sums: dict[str, str] = {}
        sums_asset = next((a for a in rel.get("assets") or [] if a.get("name") == "SHA256SUMS.txt"), None)
        if sums_asset:
            sums_path = dest / "SHA256SUMS.txt"
            subprocess.check_call(
                [
                    "curl",
                    "-fsSL",
                    "-L",
                    "-o",
                    str(sums_path),
                    f"https://github.com/{REPO}/releases/download/{tag}/SHA256SUMS.txt",
                ]
            )
            sums = parse_sums(sums_path.read_text(encoding="utf-8"))
        present = {a["name"] for a in assets}
        missing = [
            f"pareto-amp-{slug}-{tag}.bin"
            for slug in EXPECTED_SLUGS
            if f"pareto-amp-{slug}-{tag}.bin" not in present
        ]
        if missing:
            print(f"{tag}: missing {', '.join(missing)} (older release or incomplete attach)")
        for asset in assets:
            url = f"https://github.com/{REPO}/releases/download/{tag}/{asset['name']}"
            target = dest / asset["name"]
            print(f"fetch {tag}/{asset['name']}", flush=True)
            subprocess.check_call(["curl", "-fsSL", "-L", "-o", str(target), url])
            digest = sha256_file(target)
            expected = sums.get(asset["name"])
            github_digest = (asset.get("digest") or "").removeprefix("sha256:")
            if expected and digest != expected:
                raise SystemExit(f"SHA-256 mismatch for {tag}/{asset['name']}")
            if github_digest and digest != github_digest:
                raise SystemExit(f"GitHub digest mismatch for {tag}/{asset['name']}")
            copied += 1
    print(f"copied {copied} factory images")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
