"""End-to-end packaging checks; no installation, API keys, uploads or durable signing keys."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "tools/build-windows.py"
VERIFY = ROOT / "tools/verify-update.mjs"


def require(condition, reason):
    if not condition:
        raise SystemExit(reason)


def reject(*command, reason):
    result = subprocess.run(command, capture_output=True, timeout=180)
    require(result.returncode and reason in result.stderr, "Expected rejection: " + reason.decode())


def test(nsh, tmp, out):
    version = json.loads((ROOT / "phase1/app/nsh.json").read_text("utf-8"))["version"]
    name = f"Prompt-to-Print-{version}-windows-x86_64.zip"
    build = [sys.executable, BUILD, "--nsh", nsh]
    signed, manual = tmp / "signed", out or tmp / "manual"
    require(not tmp.is_relative_to(ROOT), "Set TEMP/TMPDIR outside the checkout")
    for prefix in ("fixture", "other"):
        subprocess.run([nsh, "keygen", tmp / prefix], check=True, capture_output=True)
    public, secret = tmp / "fixture.pub", tmp / "fixture.secret"
    subprocess.run([*build, "--public-key", public, "--signing-key", secret, "--out", signed],
                   check=True)
    reject("node", VERIFY, tmp / "other.pub", signed, reason=b"Invalid NSH manifest signature")
    manifest = signed / "latest.json"
    manifest.write_bytes(manifest.read_bytes() + b" ")
    reject("node", VERIFY, public, signed, reason=b"Invalid NSH manifest signature")
    reject(*build, "--public-key", public, "--signing-key", tmp / "other.secret",
           "--out", tmp / "bad", reason=b"--key is not the key")
    require(not (tmp / "bad").exists(), "Wrong key left a distributable")
    print("PASS: temporary trust root, changed manifest and mismatched keys")

    subprocess.run([*build, "--manual-only", "--out", manual], check=True)
    reject(*build, "--manual-only", "--out", manual, reason=b"Choose a new output")
    for folder in (signed, manual):
        files = {name, name + ".sha256"}
        if folder == signed:
            files.update(("latest.json", "latest.json.sig"))
        require({p.name for p in folder.iterdir()} == files, "Unexpected distribution contents")
        archive = folder / name
        digest = hashlib.sha256(archive.read_bytes()).hexdigest()
        require((folder / (name + ".sha256")).read_bytes() == f"{digest}  {name}\n".encode("ascii"),
                "Checksum file does not match the artifact")
        with zipfile.ZipFile(archive) as z:
            updater = "Prompt to Print/nsh/assets/nsh-updater.json"
            require((updater in z.namelist()) == (folder == signed), "Wrong update channel")
            require(all(not p.endswith((".test.mjs", ".secret")) for p in z.namelist()),
                    "Test code or key material bundled")
            if folder == manual:
                z.extractall(tmp / "unpacked")
    print("PASS: exact outputs, manifest separation, no overwrite, SHA-256")
    # Fail if a sidecar imports an unbundled runtime dependency. No server is started.
    subprocess.run(["node", "--input-type=module", "-e", """
      import './phase2/agent-bridge/server.mjs';
      import './phase3/slicer/server.mjs';
      import {DEFAULT_SPEC, to3mf} from './phase1/app/src/model.ts';
      if (to3mf(DEFAULT_SPEC).length < 100) throw Error('Missing bundled geometry');
    """], cwd=tmp / "unpacked/Prompt to Print", check=True, timeout=20,
        env={k: v for k, v in os.environ.items() if not k.startswith(("PTP_", "OPENAI_"))})
    print("PASS: unpacked optional modules load and 3MF generation works without credentials")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--nsh", default="nsh")
    parser.add_argument("--out", type=Path, help="Keep only a manual ZIP and checksum here")
    args = parser.parse_args()
    executable = shutil.which(args.nsh)
    require(executable, "Set --nsh to the NSH 0.9.0 CLI")
    with tempfile.TemporaryDirectory(prefix="ptp-qa-") as work:
        test(Path(executable).resolve(), Path(work).resolve(), args.out)
