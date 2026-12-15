import { test } from "node:test";
import assert from "node:assert/strict";
import { crc32 } from "node:zlib";
import { DEFAULT_SPEC, parsePrompt, validateSpec, to3mf } from "../app/src/model.ts";

test("Vietnamese template and label-only edits preserve switch and other dimensions", () => {
  const fixture = parsePrompt("Tạo clicker 32x30x10 mm, lỗ switch 14,2 mm, thành 2 mm, chữ TEST");
  assert.deepEqual(fixture, {width:32, depth:30, height:10, wall:2, switchCutout:14.2, label:"TEST"});
  const updated = parsePrompt("đổi chữ trên nắp thành DEMO", fixture);
  assert.deepEqual(updated, {...fixture, label:"DEMO"});
  assert.equal(fixture.label, "TEST");
  assert.deepEqual(parsePrompt("đổi chữ thành 2026", updated), {...updated, label:"2026"});
  assert.deepEqual(parsePrompt("xóa chữ", fixture), {...fixture, label:""});
  assert.deepEqual(parsePrompt("width 32, depth 30, height 10, wall 2, switch 14.2, label TEST"), fixture);
});

test("unsupported requests and invalid geometry cannot produce a file", () => {
  for (const p of ["", "đổi màu hồng", "rộng 12 cm", "x".repeat(513)]) assert.throws(() => parsePrompt(p));
  for (const bad of [{width: NaN}, {depth: Infinity}, {height: -1}, {wall: 0},
      {label:"A&B"}, {label:"TOOLONG1234"}, {label:"12345678"}, {switchCutout:27}]) {
    const s = {...DEFAULT_SPEC, ...bad};
    assert.ok(validateSpec(s).length);
    assert.throws(() => to3mf(s));
  }
});

// Read stored entries independently; check local CRC and directory offsets.
function read3mf(s) {
  const bytes = Buffer.from(to3mf(s));
  const parts = new Map(), end = bytes.length - 22;
  assert.equal(bytes.readUInt32LE(end), 0x06054b50);
  assert.equal(bytes.readUInt16LE(end+10), 3);
  let offset = bytes.readUInt32LE(end+16);
  for (let i=0; i<3; i++) {
    assert.equal(bytes.readUInt32LE(offset), 0x02014b50);
    const local = bytes.readUInt32LE(offset+42);
    assert.equal(bytes.readUInt32LE(local), 0x04034b50);
    assert.equal(bytes.readUInt16LE(local+8), 0);
    const n = bytes.readUInt16LE(local+26);
    const name = bytes.toString("ascii", local+30, local+30+n);
    const start = local + 30 + n + bytes.readUInt16LE(local+28);
    const part = bytes.subarray(start, start + bytes.readUInt32LE(local+18));
    assert.equal(crc32(part), bytes.readUInt32LE(local+14));
    assert.equal(crc32(part), bytes.readUInt32LE(offset+16));
    assert.equal(name, bytes.toString("ascii", offset+46, offset+46+n));
    parts.set(name, part.toString("utf8"));
    offset += 46+n + bytes.readUInt16LE(offset+30) + bytes.readUInt16LE(offset+32);
  }
  assert.equal(offset, end);
  assert.deepEqual([...parts.keys()], ["[Content_Types].xml", "_rels/.rels", "3D/3dmodel.model"]);
  assert.match(parts.get("_rels/.rels"), /Target="\/3D\/3dmodel\.model"/);
  const xml = parts.get("3D/3dmodel.model");
  assert.match(xml, /unit="millimeter"/);
  assert.match(xml, /<build><item objectid="1"\/><item objectid="2"\/><\/build>/);
  const objects = Array.from(xml.matchAll(/<object [^>]+>(.*?)<\/object>/gs), m => m[1]);
  assert.equal(objects.length, 2);
  return objects;
}

function inspect(xml) {
  const vertices = Array.from(xml.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g),
    m => m.slice(1).map(Number));
  const edges = new Set();
  let volume6 = 0;
  for (const f of xml.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"\/>/g)) {
    const [a,b,c] = f.slice(1).map(Number);
    assert.equal(new Set([a,b,c]).size, 3);
    for (const [i,j] of [[a,b],[b,c],[c,a]]) {
      const key = i + "/" + j;
      assert.ok(!edges.has(key), "duplicate directed edge");
      edges.add(key);
    }
    const [x,y,z] = vertices[a], [u,v,w] = vertices[b], [i,j,k] = vertices[c];
    volume6 += x*(v*k-w*j) + y*(w*i-u*k) + z*(u*j-v*i);
  }
  for (const edge of edges) assert.ok(edges.has(edge.split("/").reverse().join("/")), "open edge");
  const bounds = [0,1,2].map(axis => {
    const coords = vertices.map(v => v[axis]);
    return [Math.min(...coords), Math.max(...coords)];
  });
  return {volume:volume6/6, bounds};
}

test("closed, outward-oriented 3MF parts: square through-hole and separate blank cap", () => {
  const s = {...DEFAULT_SPEC, label:""};
  const [body, cap] = read3mf(s).map(inspect);
  assert.deepEqual(body.bounds, [[0,30],[0,30],[0,10]]);
  assert.equal(body.volume, (30*30-14*14)*10);
  assert.deepEqual(cap.bounds, [[35,61],[0,26],[0,2]]);
  assert.equal(cap.volume, 26*26*2);
});

test("label is raised mesh; deterministic exports and invariant base", () => {
  const s = parsePrompt("Tạo clicker 32×30×10 mm, chữ DEMO");
  const out = to3mf(s);
  assert.deepEqual(to3mf(s), out);
  assert.deepEqual(to3mf(s), out);
  const [base, cap] = read3mf(s);
  const [otherBase, otherCap] = read3mf({...s, label:"TEST"});
  assert.equal(base, otherBase);
  assert.notEqual(cap, otherCap);
  const mesh = inspect(cap);
  assert.deepEqual(mesh.bounds, [[37,65],[0,26],[0,2.6]]);
  assert.ok(mesh.volume > 28*26*2);
  assert.equal(inspect(base).volume, (32*30-14*14)*10);
});


test("quoted names are one token, never geometry or inches; reject the entire ambiguous edit", () => {
  const previous = Object.freeze({...DEFAULT_SPEC, width: 34, wall: 1.8, switchCutout: 14.2});
  for (const name of ['"2026"', "“2026”", "'2026'", "‘2026’", "2026"]) {
    assert.deepEqual(parsePrompt("đổi chữ trên nắp thành " + name, previous), {...previous, label: "2026"});
  }
  assert.deepEqual(parsePrompt('rộng 35, chữ "coca", cao 12', previous),
    {...previous, width: 35, height: 12, label: "COCA"});
  for (const bad of ['"MINH AN"', "MINH AN", "MINH.AN", "MINH,AN", "MINH WALL", "‘MINH,AN’", '"32x30x10"', '"2X2X2"', '"14mm"', '"wall2"',
      '“cao 12”', '"ĐỖ"', '"ß"', '"K"', '"COCA', '"AB”', '""', '"A" "B"', '"COCA"XX', '"TEST" chữ B']) {
    assert.throws(() => parsePrompt("rộng 38, đổi chữ thành " + bad, previous), /Chữ nổi/, bad);
  }
  for (const bad of ['rộng 12"', 'rộng 12 cm, chữ "2026"', 'rộng 39, "32x30x10"']) {
    assert.throws(() => parsePrompt(bad, previous));
  }
  assert.deepEqual(previous, {...DEFAULT_SPEC, width: 34, wall: 1.8, switchCutout: 14.2});
});
