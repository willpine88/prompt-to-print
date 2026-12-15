"""Offline, independent readback of generated fixtures. No slicing or device calls.

Run from a QA environment with lib3mf 2.5.0 and Node.js 24. See docs/ACCEPTANCE.md.
"""
from hashlib import sha256
from itertools import product
import json
from math import fsum, isclose
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from unittest import TestCase, main
from zipfile import BadZipFile, ZipFile

import lib3mf

ROOT = Path(__file__).resolve().parents[2]
EXPORT = ROOT / "phase1/app/tools/export-3mf.mjs"
MODEL = "3D/3dmodel.model"
PARTS = ["[Content_Types].xml", "_rels/.rels", MODEL]
SDK = lib3mf.get_wrapper()

# Reviewed byte goldens from cac917a. The SDK also checks the meaning of these bytes.
# width, hole (mm), label, raised pixel count, signed cap volume (mm³), SHA-256.
CASES = {
    "blank": (30, 14, "", 0, 1352, "786aa8f9f10d9645adfb2c8d462581cbb20a9735d2555c7983be2302c8a5409c"),
    "demo": (30, 14, "DEMO", 40, 1399.04, "4c9a5631c4d2ddbcfebf833ed6bfc84d35cd382ab373e372a53147aa2e3d767a"),
    "coca": (30, 14, "COCA", 32, 1389.632, "bd3742a9109872767ddaf882575d15c2f4e6b2ab505ca7142492b3762910dbed"),
    "numeric": (34, 14.2, "2026", 41, 1628.33333, "ef0533e7dcafbb95cb9bb68afa5944e5f768d66882907cf45ba1cbf50d0958b4"),
    "wide": (200, 14, "COCA", 32, 10254.208, "ed6ff34cfa7f3f17b2ce9f9d9c4ce1010705073d4de1b9110f37a3c535bd46ee"),
}


def signed_volume(points, triangles):
    def det(face):
        (x, y, z), (a, b, c), (u, v, w) = (points[k] for k in face)
        return x * (b*w - c*v) + y * (c*u - a*w) + z * (a*v - b*u)
    return fsum(map(det, triangles)) / 6


class ExportAcceptance(TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        # The original generator writes next to its own source. Isolate it.
        self.generator = shutil.copy(ROOT / "tools/phase0/cube.py", self.folder)
        self.assertEqual(SDK.GetLibraryVersion(), (2, 5, 0))

    def cube(self):
        subprocess.run([sys.executable, self.generator], check=True, timeout=15)
        return self.folder / "cube-20mm.3mf"

    def readback(self, path):
        # Only the exact three geometry parts are allowed. No embedded profiles/G-code.
        with ZipFile(path) as archive:
            self.assertCountEqual(archive.namelist(), PARTS)
            self.assertIsNone(archive.testzip())
        model = SDK.CreateModel()
        reader = model.QueryReader("3mf")
        reader.SetStrictModeActive(True)
        reader.ReadFromFile(str(path))
        self.assertEqual(reader.GetWarningCount(), 0)
        self.assertEqual(model.GetUnit(), lib3mf.ModelUnit.MilliMeter)
        items = model.GetBuildItems()
        meshes = {}
        while items.MoveNext():
            item = items.GetCurrent()
            self.assertFalse(item.HasObjectTransform())
            obj = item.GetObjectResource()
            self.assertTrue(obj.IsMeshObject() and obj.IsValid() and obj.IsManifoldAndOriented())
            name = obj.GetName()
            self.assertNotIn(name, meshes)
            points = [tuple(v.Coordinates) for v in obj.GetVertices()]
            faces = [tuple(f.Indices) for f in obj.GetTriangleIndices()]
            meshes[name] = points, faces
        self.assertEqual(len(meshes), model.GetObjects().Count())
        return meshes

    def test_cube(self):
        outputs = [self.cube().read_bytes() for _ in range(3)]
        self.assertEqual(len(set(outputs)), 1)
        meshes = self.readback(self.folder / "cube-20mm.3mf")
        self.assertEqual(len(meshes), 1)
        points, faces = next(iter(meshes.values()))
        self.assertCountEqual(points, product((0, 20), repeat=3))
        self.assertEqual(len(faces), 12)
        self.assertEqual(signed_volume(points, faces), 8000)

    def test_clickers(self):
        same_base = []
        for name, (width, cutout, label, dots, volume, digest) in CASES.items():
            with self.subTest(name=name):
                hole = str(cutout).replace(".", ",")
                lettering = "chữ " + label if label else "xóa chữ"
                prompt = f"Tạo clicker {width}x30x10 mm, lỗ switch {hole} mm, thành 2 mm, {lettering}"
                for attempt in range(3):
                    path = self.folder / f"{name}-{attempt}.3mf"
                    result = subprocess.run(["node", EXPORT, "--prompt", prompt, "--out", path],
                                            check=True, capture_output=True, timeout=15)
                    report = json.loads(result.stdout)
                    self.assertEqual(report["kind"], "geometry-only")
                    self.assertEqual(report["spec"], dict(width=width, depth=30, height=10, wall=2,
                                                          switchCutout=cutout, label=label))
                    self.assertEqual(sha256(path.read_bytes()).hexdigest(), digest)
                meshes = self.readback(path)
                self.assertCountEqual(meshes, ["Base", "Cap"])
                body, faces = meshes["Base"]
                if width == 30:
                    same_base.append(meshes["Base"])
                # Both faces of the through-hole must have exactly the same centered corners.
                expected = list(product((0, width), (0, 30), (0, 10)))
                xs = [(width + i * cutout) / 2 for i in (-1, 1)]
                ys = [(30 + i * cutout) / 2 for i in (-1, 1)]
                expected.extend(product(xs, ys, (0, 10)))
                self.assertEqual(len(body), len(expected))
                for p, q in zip(sorted(body), sorted(expected)):
                    for actual, target in zip(p, q):
                        self.assertAlmostEqual(actual, target, delta=0.001)
                self.assertAlmostEqual(signed_volume(body, faces), (width*30-cutout**2)*10, delta=0.01)
                cap, faces = meshes["Cap"]
                height = 2.6 if label else 2
                bounds = [(min(axis), max(axis)) for axis in zip(*cap)]
                self.assertEqual(bounds[:2], [(width+5, 2*width+1), (0, 26)])
                self.assertEqual(bounds[2][0], 0)
                self.assertAlmostEqual(bounds[2][1], height, delta=0.001)
                self.assertEqual(sum(isclose(z, 2.6, abs_tol=0.001) for _, _, z in cap), 4*dots)
                self.assertAlmostEqual(signed_volume(cap, faces), volume, delta=0.01)
                if name == "wide":
                    self.assertEqual(bounds[0][1], 401)  # Valid geometry, not a valid A2L layout.
        self.assertEqual(len(same_base), 3)
        self.assertTrue(all(base == same_base[0] for base in same_base[1:]))

    def test_reject_broken_fixtures(self):
        path = self.cube()
        with ZipFile(path) as archive:
            parts = {key: archive.read(key) for key in PARTS}
        for defect, bad in {
            "unit": parts[MODEL].replace(b"millimeter", b"inch"),
            "open": parts[MODEL].replace(b'<triangle v1="0" v2="2" v3="1"/>', b""),
        }.items():
            with self.subTest(defect=defect):
                self.assertNotEqual(bad, parts[MODEL])
                with ZipFile(path, "w") as archive:
                    for key, value in parts.items():
                        archive.writestr(key, bad if key == MODEL else value)
                with self.assertRaises((AssertionError, lib3mf.ELib3MFException)):
                    self.readback(path)
        path.write_bytes(path.read_bytes()[:-22])
        with self.assertRaises(BadZipFile):
            self.readback(path)


if __name__ == "__main__":
    main(verbosity=2)
