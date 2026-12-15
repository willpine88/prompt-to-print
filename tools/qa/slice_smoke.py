"""Optional real local worker + NSH headless smoke; never confirm an import or send a job."""
from hashlib import sha256
import json
from math import isclose, pi
import os
from pathlib import Path
from queue import Empty, Queue
import re
import secrets
import shutil
import sys
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread
from xml.etree import ElementTree
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[2]
WORKER = ROOT / "phase3/slicer/server.mjs"


def require(condition, reason):
    if not condition:
        raise AssertionError(reason)


def inspect_plate(archive, *, cube=False):
    """Read only our freshly generated, single-filament 0.20 mm fixtures."""
    with ZipFile(archive) as z:
        require(z.testzip() is None, "Corrupt plate")
        plate = json.loads(z.read("Metadata/plate_1.json"))
        profile = json.loads(z.read("Metadata/project_settings.config"))
        info = ElementTree.fromstring(z.read("Metadata/slice_info.config")).find("plate")
        gcode = z.read("Metadata/plate_1.gcode").decode("utf-8")
    values = {m.get("key"): m.get("value") for m in info.findall("metadata")}
    require(profile["printer_settings_id"] == "Bambu Lab A2L 0.4 nozzle"
            and profile["print_settings_id"] == "0.20mm Standard @BBL A2L"
            and profile["filament_settings_id"] == ["Bambu PLA Basic @BBL A2L 0.4 nozzle"]
            and values["outside"] == "false", "Unexpected preset or outside build volume")
    require("; BambuStudio 02.09.02.65" in gcode, "Unreviewed engine")
    layers = [float(z) for z in re.findall(r"^; Z_HEIGHT: ([.\d]+)", gcode, re.M)]
    expected = 100 if cube else 50
    require(len(layers) == expected == gcode.count("; CHANGE_LAYER")
            and f"; total layer number: {expected}\n" in gcode
            and all(isclose(z, i/5) for i, z in enumerate(layers, 1)), "Inconsistent layers")
    # Slicer placement can differ from input placement; check each footprint separately.
    obj = sorted(plate["bbox_objects"], key=lambda item: item["area"])
    dimensions = [(20, 400)] if cube else [(26, 676), (30, 704)]
    require(len(obj) == len(dimensions), "Wrong number of footprints")
    for part, (span, area) in zip(obj, dimensions):
        x, y, u, v = part["bbox"]
        require(0 <= x < u <= 330 and 0 <= y < v <= 320 and
                all(abs(d - span) <= 0.1 for d in (u-x, v-y))
                and abs(part["area"] - area) <= 0.1, "Wrong footprint or switch cutout")
    # Compare estimated *total* time, not just object time. Cross-check weight from length.
    minutes, seconds = re.search(r"total estimated time: (\d+)m (\d+)s", gcode).groups()
    duration = int(minutes) * 60 + int(seconds)
    grams = float(values["weight"])
    length = float(re.search(r"total filament length \[mm\] : ([\d.]+)", gcode).group(1))
    density = float(profile["filament_density"][0])
    diameter = float(profile["filament_diameter"][0])
    require(int(values["prediction"]) == duration > 0, "Total estimate mismatch")
    require(grams > 0 and abs(grams - pi * (diameter/2)**2 * length * density / 1000) <= 0.01
            and f"total filament weight [g] : {grams:.2f}\n" in gcode, "Filament estimate mismatch")
    return expected, duration, grams


# Import the real worker and opt into a single disposable, loopback-only test session.
# No terminal prompt, API provider, updater, URL handler, or printer is involved.
BOOT = """
import { createSlicer } from './phase3/slicer/server.mjs';
const pairingCode = process.env.PTP_QA_PAIR;
delete process.env.PTP_QA_PAIR;
createSlicer({ pairingCode }).listen(43128, '127.0.0.1', () => console.log('ready'));
"""

PROBE = """
import { open, test, expect } from 'nsh/test';
test('fresh DEMO → local Bambu slice → inspect → invalidate', async () => {
  const app = await open('./App.tsx', {
    width: 1060, height: 760, platform: 'windows', network: 'live',
    storage: { 'updates.auto.v1': 'off' }
  });
  await app.type('command', 'rộng 200, chữ COCA');
  await app.press('Áp dụng');
  await app.waitFor('01   Thân    200 × 30 × 10 mm');
  await app.press('Chuẩn bị in');
  await app.type('slice-pairing', 'QA_PAIR');
  await app.press('Cắt lớp');
  await app.waitUntil(() => app.texts().join(' ').includes('Mẫu vượt vùng in'));
  expect(app.shows('slice-estimates')).toBe(false);
  expect(app.texts()).toContain('Chữ nổi 0.6 mm: COCA');
  await app.type('command', 'rộng 30, đổi chữ thành DEMO');
  await app.press('Áp dụng');
  await app.waitFor('Chữ nổi 0.6 mm: DEMO');
  await app.waitFor('01   Thân    30 × 30 × 10 mm');
  await app.press('Cắt lớp');
  for (let i = 0; i < 950 && app.shows('Hủy cắt lớp'); ++i) await app.wait(100);
  const label = app.texts().find(s => s.includes('Ước tính từ Bambu Studio'));
  if (!label) throw Error('No slice estimate: ' + app.texts().slice(-8).join(' | '));
  console.log('PTP_UI_SUMMARY:' + label);
  expect(app.shows('slice-layer')).toBe(true);
  expect(app.texts().join(' ')).toContain('Z 0,20 mm');
  await app.press('Kiểm tra gói cắt lớp');
  await app.waitFor('handoff-path');
  console.log('PTP_DIGEST:' + app.texts().find(t => t.startsWith('SHA-256: '))?.replaceAll('\\n', ''));
  console.log('PTP_PATH:' + app.texts().find(t => t.endsWith('.gcode.3mf')));
  await app.press('Mẫu sau');
  expect(app.texts().join(' ')).not.toContain('Z 0,20 mm');
  await app.press('Đổi chữ thành COCA');
  await app.press('Hoàn tác');
  expect(app.shows('slice-estimates')).toBe(false);
  expect(app.shows('Kiểm tra gói cắt lớp')).toBe(false);
  expect(app.shows('handoff-path')).toBe(false);
  expect(app.shows('Sao chép đường dẫn')).toBe(false);
  await app.press('Xóa mã');
  expect(app.openedUrls()).toHaveLength(0);
});
"""


def launch_probe(folder, env, nsh):
    token = secrets.token_hex(16)
    app = folder / "app"
    app.mkdir()
    source = ROOT / "phase1/app"
    for name in ("App.tsx", "nsh.json"):
        shutil.copy(source / name, app)
    shutil.copytree(source / "src", app / "src")
    probe = app / "Loopback.test.tsx"
    probe.write_text(PROBE.replace("QA_PAIR", token), encoding="utf-8")
    with subprocess.Popen(["node", "--input-type=module", "-e", BOOT], cwd=ROOT,
                          env={**env, "PTP_QA_PAIR": token}, stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT) as worker:
        try:
            ready = Queue()
            Thread(target=lambda: ready.put(worker.stdout.readline()), daemon=True).start()
            try:
                require(ready.get(timeout=10).strip() == b"ready", "Worker not ready. Check port 43128.")
            except Empty as err:
                raise RuntimeError("Worker timed out at startup") from err
            run = subprocess.run([nsh, "test", "--release", probe.name], cwd=app, env=env,
                                 stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=120)
            log = run.stdout.decode("utf-8", errors="replace").replace(token, "[redacted]")
            require(run.returncode == 0, log[-1500:])
        finally:
            worker.terminate()
            try:
                worker.wait(timeout=5)
            except subprocess.TimeoutExpired:
                worker.kill()
    return log


def verify_cube(folder, env):
    # Generate in a disposable checkout so QA never overwrites the user's fixture.
    for source in (ROOT / "tools/phase0/cube.py", ROOT / "phase1/app/src/model.ts",
                   *WORKER.parent.glob("*.mjs")):
        dest = folder / source.relative_to(ROOT)
        dest.parent.mkdir(exist_ok=True, parents=True)
        shutil.copy(source, dest)
    subprocess.run([sys.executable, "tools/phase0/cube.py"], cwd=folder, env=env, check=True, timeout=15)
    run = subprocess.run(["node", "phase3/slicer/cli.mjs", "cube"], cwd=folder,
                         env=env, check=True, stdout=subprocess.PIPE, timeout=110)
    job = json.loads(run.stdout)
    path = Path(job["path"])
    require(path.parent == folder / "PromptToPrint/slices" and not path.is_symlink()
            and job["sha256"] == sha256(path.read_bytes()).hexdigest(), "Cube path or digest mismatch")
    measured = inspect_plate(path, cube=True)
    require(measured == (job["layers"], job["seconds"], job["grams"]), "Inconsistent cube estimates")
    print(f"Cube: {measured[0]} layers, {measured[1]} s, {measured[2]:.2f} g. SHA256 {job['sha256']}")


def main():
    require(sys.platform == "linux", "This isolated HOME smoke targets Linux headless, not native Windows")
    nsh = shutil.which("nsh")
    require(nsh and WORKER.is_file(), "Need NSH 0.9.0 on PATH and the complete repository")
    binary = os.environ.get("PTP_BAMBU_STUDIO", "")
    require(Path(binary).is_absolute() and Path(binary).is_file(), "Set PTP_BAMBU_STUDIO to the tested binary")
    with TemporaryDirectory(prefix="ptp-qa-") as tmp:
        folder = Path(tmp)
        env = {"PATH": os.environ["PATH"], "HOME": tmp, "LANG": "C.UTF-8", "PTP_BAMBU_STUDIO": binary}
        log = launch_probe(folder, env, nsh)
        files = list((folder / "PromptToPrint/slices").glob("ptp-*.gcode.3mf"))
        require(len(files) == 1, "Expected exactly one new job")
        digest = sha256(files[0].read_bytes()).hexdigest()
        require(f"PTP_DIGEST:SHA-256: {digest}" in log and f"PTP_PATH:{files[0]}" in log,
                "Path or SHA-256 displayed by the app disagrees with the saved file")
        layers, seconds, grams = inspect_plate(files[0])
        weight = f"{grams:.2f}".replace(".", ",")
        require(f"{layers} lớp" in log and f"{seconds//60} phút {seconds%60} giây" in log
                and f"Nhựa {weight} g" in log, "UI estimates disagree with saved plate")
        print(f"DEMO: {layers} layers, {seconds} s, {grams:.2f} g. SHA256 {digest}")
        verify_cube(folder, env)
        print("PASS: isolated NSH headless → real worker → local CLI → UI. No handoff or printer.")


if __name__ == "__main__":
    main()
