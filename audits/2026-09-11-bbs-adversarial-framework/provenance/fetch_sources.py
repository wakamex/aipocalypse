#!/usr/bin/env python3
"""Fetch public pinned-source candidates and verify registry archive hashes."""
import argparse
import base64
import concurrent.futures
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import subprocess
import tarfile
import tomllib
import urllib.request

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
REPOS = {
    "crypto": "1929e47ad4d004c3bb99a14d0ce6223deb03c9e9",
    "crypto-wasm": "45d488e0c9b8819e7d5a38724dcaca690dca5391",
    "crypto-wasm-ts": "eb75c996c25deb985cf853a63d0f173f7e5413e5",
}


def fetch(url):
    with urllib.request.urlopen(url, timeout=60) as response:
        return response.read()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", default="/tmp/bbs-adversarial-20260911")
    args = parser.parse_args()
    cache = Path(args.cache)
    cache.mkdir(parents=True, exist_ok=True)
    for repo, revision in REPOS.items():
        dest = cache / repo
        if not (dest / ".git").exists():
            subprocess.run(["git", "clone", "--filter=blob:none", f"https://github.com/docknetwork/{repo}.git", str(dest)], check=True)
        subprocess.run(["git", "checkout", "--detach", revision], cwd=dest, check=True)
    lock = tomllib.loads((cache / "crypto-wasm/Cargo.lock").read_text())
    names = {"bbs_plus", "proof_system", "schnorr_pok", "dock_crypto_utils", "dock_merlin", "ark-bls12-381", "ark-ec", "ark-ff", "ark-serialize", "ark-std", "getrandom", "rand", "rand_core", "rand_chacha", "blake2", "wasm-bindgen"}
    packages = [p for p in lock["package"] if p["name"] in names]

    def crate(p):
        name, version = p["name"], p["version"]
        url = f"https://static.crates.io/crates/{name}/{name}-{version}.crate"
        body = fetch(url)
        digest = hashlib.sha256(body).hexdigest()
        assert digest == p["checksum"], (name, version, digest)
        archive = cache / f"{name}-{version}.crate"
        archive.write_bytes(body)
        with tarfile.open(archive) as tar:
            tar.extractall(cache / "crates", filter="data")
        vcs = cache / "crates" / f"{name}-{version}" / ".cargo_vcs_info.json"
        return {**p, "url": url, "sha256_verified": digest, "vcs": json.loads(vcs.read_text()) if vcs.exists() else None}

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        crates = list(pool.map(crate, packages))
    npm = []
    for name, version, installed in [("crypto-wasm", "0.33.0", "crypto-wasm-new"), ("crypto-wasm-ts", "0.67.0", "@docknetwork/crypto-wasm-ts")]:
        url = f"https://registry.npmjs.org/@docknetwork/{name}/{version}"
        info = json.loads(fetch(url))
        body = fetch(info["dist"]["tarball"])
        integrity = "sha512-" + base64.b64encode(hashlib.sha512(body).digest()).decode()
        assert integrity == info["dist"]["integrity"]
        archive = cache / f"{name}-{version}.tgz"
        archive.write_bytes(body)
        unpacked = cache / f"npm-{name}-{version}"
        with tarfile.open(archive) as tar:
            tar.extractall(unpacked, filter="data")
        files, differences = [], []
        for file in sorted((unpacked / "package").rglob("*")):
            if not file.is_file():
                continue
            relative = file.relative_to(unpacked / "package")
            actual = ROOT / "node_modules" / installed / relative
            same = actual.exists() and file.read_bytes() == actual.read_bytes()
            if not same:
                differences.append(str(relative))
            files.append({"path": str(relative), "sha256": hashlib.sha256(file.read_bytes()).hexdigest(), "installed_equal": same})
        npm.append({"name": info["name"], "version": version, "metadata_url": url, "dist": info["dist"], "gitHead": info.get("gitHead"), "provenance": info.get("dist", {}).get("attestations"), "sha256": hashlib.sha256(body).hexdigest(), "files": files, "installed_differences": differences})
    (HERE / "source-manifest.json").write_text(json.dumps({"retrieved_at": datetime.now(timezone.utc).isoformat(), "repositories": REPOS, "crates": crates, "npm": npm}, indent=2) + "\n")
    print(json.dumps({"cache": str(cache), "crates": len(crates), "npm_differences": {p["name"]: p["installed_differences"] for p in npm}, "dock_revisions": sorted({p["vcs"]["git"]["sha1"] for p in crates if p["vcs"] and p["name"] in {"bbs_plus", "proof_system", "schnorr_pok", "dock_crypto_utils"}})}, indent=2))


if __name__ == "__main__":
    main()
