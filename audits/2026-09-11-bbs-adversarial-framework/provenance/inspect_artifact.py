#!/usr/bin/env python3
"""Inspect artifact metadata and source correspondence without executing WASM."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import subprocess

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
REVISION = "1929e47ad4d004c3bb99a14d0ce6223deb03c9e9"


class Reader:
    def __init__(self, data):
        self.data = data
        self.pos = 0

    def uint(self):
        value = shift = 0
        while True:
            byte = self.data[self.pos]
            self.pos += 1
            value |= (byte & 127) << shift
            if not byte & 128:
                return value
            shift += 7
            assert shift <= 35

    def take(self, size):
        value = self.data[self.pos:self.pos + size]
        assert len(value) == size
        self.pos += size
        return value

    def string(self):
        return self.take(self.uint()).decode()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", default="/tmp/bbs-adversarial-20260911")
    cache = Path(parser.parse_args().cache)
    package = ROOT / "node_modules/crypto-wasm-new/lib"
    encoded = (package / "dock_crypto_wasm_bs64.js").read_text()
    match = re.fullmatch(r"\s*module.exports = Buffer.from\('([A-Za-z0-9+/=]+)', 'base64'\);?\s*", encoded)
    assert match, "Unexpected WASM carrier format"
    binary = base64.b64decode(match[1], validate=True)
    assert binary[:8] == b"\0asm\1\0\0\0"
    sections = Reader(binary[8:])
    custom, producers = [], {}
    while sections.pos < len(sections.data):
        section_id = sections.take(1)[0]
        body = Reader(sections.take(sections.uint()))
        if section_id != 0:
            continue
        name = body.string()
        custom.append({"name": name, "size": len(body.data)})
        if name == "producers":
            for _ in range(body.uint()):
                field = body.string()
                values = []
                for _ in range(body.uint()):
                    values.append({"name": body.string(), "version": body.string()})
                producers[field] = values
    # Retain source basenames only, removing upstream builders' machine paths.
    embedded = sorted({x.decode() for x in re.findall(rb"(?:bbs_plus|proof_system|schnorr_pok|dock_crypto_utils|dock_merlin|ark-[a-z0-9_-]+|rand_chacha)-[0-9]+\.[0-9]+\.[0-9]+/src/[A-Za-z0-9_./-]+\.rs", binary)})
    js = []
    for source in sorted((cache / "crypto-wasm/src/js").rglob("*")):
        if source.is_file():
            rel = source.relative_to(cache / "crypto-wasm/src/js")
            target = package / rel
            js.append({"path": str(rel), "same": target.exists() and target.read_bytes() == source.read_bytes()})
    crates = []
    for name, version, vcs_path in [("bbs_plus", "0.22.0", "bbs_plus"), ("proof_system", "0.31.0", "proof_system"), ("schnorr_pok", "0.20.0", "schnorr_pok"), ("dock_crypto_utils", "0.20.0", "utils"), ("dock_merlin", "3.0.0", "merlin")]:
        directory = cache / "crates" / f"{name}-{version}"
        info = json.loads((directory / ".cargo_vcs_info.json").read_text())
        revision = info["git"]["sha1"]
        same, different = 0, []
        for source in sorted((directory / "src").rglob("*.rs")):
            rel = source.relative_to(directory)
            git = subprocess.run(["git", "show", f"{revision}:{vcs_path}/{rel}"], cwd=cache / "crypto", capture_output=True, check=True).stdout
            if source.read_bytes() == git:
                same += 1
            else:
                different.append(str(rel))
        crates.append({"crate": name, "version": version, "git_revision": revision, "rust_source_files_equal": same, "differences": different})
    report = {"binary_size": len(binary), "binary_sha256": hashlib.sha256(binary).hexdigest(), "custom_sections": custom, "producers": producers, "embedded_source_basenames": embedded, "wasm_js_source_files": js, "crate_git_source_correspondence": crates, "reproducible_wasm_build_performed": False}
    (HERE / "artifact-inspection.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps({"binary_size": len(binary), "binary_sha256": report["binary_sha256"], "producers": producers, "wasm_js_equal": sum(x["same"] for x in js), "wasm_js_total": len(js), "crate_git_source_correspondence": crates}, indent=2))


if __name__ == "__main__":
    main()
