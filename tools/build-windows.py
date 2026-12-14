"""Create one portable distribution, optionally with a signed updater feed. No uploads."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "phase1/app"
NAME = "Prompt to Print"
APP_ID = "app.prompttoprint.studio"
BASE = "https://github.com/willpine88/prompt-to-print/releases/download/v"
EXTRAS = (
    "docs/PREVIEW-QUICKSTART.md",
    "docs/UPDATES.md",
    "phase1/app/src/model.ts",
    "phase2/agent-bridge/README.md",
    "phase2/agent-bridge/server.mjs",
    "phase2/agent-bridge/openai.mjs",
    "phase2/agent-bridge/propose.mjs",
)


def require(condition, reason):
    if not condition:
        raise SystemExit(reason)


def build():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True, help="New directory, never overwritten")
    parser.add_argument("--nsh", default="nsh", help="NSH 0.9.0 executable")
    parser.add_argument("--license", type=Path, help="NSH LICENSE-APACHE (defaults to SDK copy)")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--manual-only", action="store_true", help="No signing or unattended installation")
    mode.add_argument("--public-key", type=Path, help="Trusted NSH .pub outside the checkout")
    parser.add_argument("--signing-key", type=Path, help="Matching NSH .secret outside the checkout")
    args = parser.parse_args()
    if bool(args.public_key) != bool(args.signing_key):
        parser.error("Supply both keys for a signed build; supply neither for --manual-only")
    out = args.out.resolve()
    require(not out.exists(), "Choose a new output directory")
    nsh = shutil.which(args.nsh)
    require(nsh, "NSH CLI not found")
    nsh = Path(nsh).resolve()
    version_output = subprocess.check_output([nsh, "--version"], text=True).strip()
    require(version_output.split()[:2] == ["nsh", "0.9.0"], "Use the tested NSH 0.9.0 toolchain")
    license_path = args.license or nsh.parent.parent / "LICENSE-APACHE"
    require(license_path.is_file(), "Point --license at the NSH LICENSE-APACHE")
    config = json.loads((APP / "nsh.json").read_text("utf-8"))
    require(config["id"] == APP_ID and config["name"] == NAME and "updater" not in config,
            "Unexpected host configuration")
    version = config["version"]
    require(re.fullmatch(r"\d+\.\d+\.\d+(?:-(preview|beta|rc|dev)\.\d+)?", version),
            "Unsupported version")
    source = (APP / "src/updates.ts").read_text("utf-8")
    require(f'export const VERSION = "{version}";' in source and
            f'export const BUILD = {config["build"]};' in source, "App version/build mismatch")
    if not args.manual_only:
        public, secret = args.public_key.resolve(), args.signing_key.resolve()
        require(all(p.is_file() and not p.is_relative_to(ROOT) for p in (public, secret)),
                "Keep both signing files outside the repository")
        key = public.read_text("ascii").strip()
        require(len(base64.b64decode(key, validate=True)) == 32, "Invalid NSH public key")
        config["updater"] = {"source": "runtime", "publicKey": key}

    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent) as tmp:
        work = Path(tmp)
        staged, packaged, dist = work / "app", work / "package", work / "dist"
        dist.mkdir()
        shutil.copytree(APP / "src", staged / "src")
        shutil.copy2(APP / "App.tsx", staged)
        (staged / "nsh.json").write_text(json.dumps(config, ensure_ascii=False), encoding="utf-8")
        subprocess.run([nsh, "package", "--target", "windows", "--out", packaged], cwd=staged, check=True)
        archive = dist / f"Prompt-to-Print-{version}-windows-x86_64.zip"
        # Append only known files to NSH's own build. Never sign a previously published download.
        shutil.copyfile(packaged / (NAME + ".zip" if args.manual_only else archive.name), archive)
        with zipfile.ZipFile(archive, "a", compression=zipfile.ZIP_DEFLATED) as z:
            z.write(license_path, NAME + "/NSH-LICENSE-APACHE.txt")
            for member in EXTRAS:
                z.write(ROOT / member, NAME + "/" + member)
        with zipfile.ZipFile(archive) as z:
            require(not z.testzip() and len(z.namelist()) == len(set(z.namelist())), "Invalid ZIP")
            require(all(n.startswith(NAME + "/") for n in z.namelist()), "App root changed")
            updater_file = NAME + "/nsh/assets/nsh-updater.json"
            if args.manual_only:
                require(updater_file not in z.namelist(), "Unexpected updater configuration")
            else:
                settings = json.loads(z.read(updater_file))
                require(settings.get("publicKey") == key and settings.get("source") == "runtime"
                        and not settings.get("allowHttp"), "Wrong signing key or update source")
        digest = hashlib.sha256(archive.read_bytes()).hexdigest()
        if not args.manual_only:
            base = BASE + version
            subprocess.run([nsh, "update-manifest", archive, "--key", secret, "--base-url", base,
                            "-o", dist], cwd=staged, check=True)
            manifest = json.loads((dist / "latest.json").read_text("utf-8"))
            target = manifest["platforms"]["windows-x86_64"]
            require(manifest["id"] == APP_ID and manifest["version"] == version and
                    target["url"] == base + "/" + archive.name and target["sha256"] == digest and
                    target["size"] == archive.stat().st_size, "Wrong manifest target")
            subprocess.run(["node", ROOT / "tools/verify-update.mjs", public, dist], check=True)
        dist.rename(out)
        print(f"SHA-256 {digest}  {archive.name}")
        print(f"Prepared v{version} in {out}. No release was uploaded.")


if __name__ == "__main__":
    build()
