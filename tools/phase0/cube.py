"""Generate a deterministic 20 mm geometry-only 3MF. No profiles or printer commands."""
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile, ZipInfo

POINTS = [(0,0,0), (20,0,0), (20,20,0), (0,20,0),
          (0,0,20), (20,0,20), (20,20,20), (0,20,20)]
FACES = [(0,2,1), (0,3,2), (4,5,6), (4,6,7),
         (0,1,5), (0,5,4), (1,2,6), (1,6,5),
         (2,3,7), (2,7,6), (3,0,4), (3,4,7)]


def cube_bytes():
    vertices = ''.join(f'<vertex x="{x}" y="{y}" z="{z}"/>' for x,y,z in POINTS)
    triangles = ''.join(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>' for a,b,c in FACES)
    parts = {
        '[Content_Types].xml': """<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>""",
        '_rels/.rels': """<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="r1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model"/>
</Relationships>""",
        '3D/3dmodel.model': f"""<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
<resources><object id="1" type="model"><mesh><vertices>{vertices}</vertices>
<triangles>{triangles}</triangles></mesh></object></resources>
<build><item objectid="1"/></build></model>"""
    }
    output = BytesIO()
    with ZipFile(output, 'w') as archive:
        for name, data in parts.items():
            entry = ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            entry.create_system = 3
            archive.writestr(entry, data.encode('utf-8'))
    return output.getvalue()


if __name__ == '__main__':
    Path(__file__).with_name('cube-20mm.3mf').write_bytes(cube_bytes())

