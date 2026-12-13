"""Run from this folder: python -m unittest -v."""
from collections import Counter
from io import BytesIO
from itertools import product
from unittest import TestCase
from xml.etree import ElementTree as ET
from zipfile import ZipFile
from cube import cube_bytes


class CubeTest(TestCase):
    def test_package(self):
        content = cube_bytes()
        self.assertEqual(content, cube_bytes())
        with ZipFile(BytesIO(content)) as z:
            self.assertIsNone(z.testzip())
            self.assertEqual(z.namelist(), ['[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model'])
            types, rels, model = [ET.fromstring(z.read(n)) for n in z.namelist()]
            self.assertEqual(types[1].get('Extension'), 'model')
            self.assertEqual(rels[0].get('Target'), '/3D/3dmodel.model')
            self.assertEqual(model.get('unit'), 'millimeter')
            self.assertEqual(model.find('./{*}build/{*}item').get('objectid'), '1')
            self.assertEqual(model.find('./{*}resources/{*}object').get('id'), '1')

    def test_geometry(self):
        with ZipFile(BytesIO(cube_bytes())) as z:
            m = ET.fromstring(z.read('3D/3dmodel.model'))
        points = [tuple(int(v.get(k)) for k in 'xyz') for v in m.findall('.//{*}vertex')]
        self.assertCountEqual(points, product((0, 20), repeat=3))
        faces = [tuple(int(t.get(k)) for k in ('v1','v2','v3')) for t in m.findall('.//{*}triangle')]
        self.assertEqual(len(faces), 12)
        edges = Counter()
        volume6 = 0
        for a,b,c in faces:
            self.assertEqual(len({a,b,c}), 3)
            self.assertTrue(0 <= min(a,b,c) and max(a,b,c) < 8)
            edges.update(((a,b), (b,c), (c,a)))
            x,y,z = points[a]
            u,v,w = points[b]
            i,j,k = points[c]
            volume6 += x*(v*k-w*j) + y*(w*i-u*k) + z*(u*j-v*i)
        for a,b in edges:
            self.assertEqual((edges[a,b], edges[b,a]), (1,1))
        self.assertEqual(volume6, 6*8000)

