/** Clicker geometry fixture, in mm. Not a calibrated switch or printer profile. */
export type ClickerSpec = {
  width: number; depth: number; height: number; wall: number; switchCutout: number; label: string;
};

export const DEFAULT_SPEC: ClickerSpec = Object.freeze({
  width: 30, depth: 30, height: 10, wall: 2, switchCutout: 14, label: "DEMO",
});

const labelError = () => new Error("Chữ nổi: nhập trọn một tên gồm 1–8 ký tự A–Z hoặc 0–9, không dấu cách. Dùng “xóa chữ” để bỏ chữ.");
function labelValue(value: string): string {
  // Check *before* uppercasing: ß, ı, etc. must not silently become ASCII.
  if (!/^[A-Za-z0-9]{1,8}$/.test(value) ||
      /\d[xX]\d|^\d+(?:mm|cm|inches|inch|in|m)$|^(?:width|depth|height|wall|cutout|switch)\d+$/i.test(value)) {
    throw labelError();
  }
  return value.toUpperCase();
}

/** Read the entire literal, or fail before interpreting any of its text as geometry. */
export function quotedLabel(prompt: string): { token: string; value: string } | undefined {
  const marks = prompt.match(/["'“”‘’]/g);
  if (!marks) return;
  const token = prompt.match(/(?:"[^"]*"|'[^']*'|“[^”]*”|‘[^’]*’)(?=$|[\s,;.!])/);
  if (marks.length !== 2 || !token) throw labelError();
  return { token: token[0], value: labelValue(token[0].slice(1, -1)) };
}

/** Local templates, not a general-purpose language model or a code interpreter. */
export function parsePrompt(prompt: string, previous: ClickerSpec = DEFAULT_SPEC): ClickerSpec {
  const raw = prompt.trim();
  if (!raw || raw.length > 512) throw new Error("Nhập yêu cầu từ 1 đến 512 ký tự.");
  const literal = quotedLabel(raw);
  let text = raw.normalize("NFC");
  const next = { ...previous };
  let recognized = false;
  const fields = {
    width: "rộng|ngang|width", depth: "sâu|dài|depth", height: "cao|height",
    switchCutout: "lỗ(?:\\s+switch)?|switch(?:\\s+cutout)?|cutout",
    wall: "độ dày|dày|thành(?:\\s+vỏ)?|vách|wall",
  };
  const clear = /(?:^|[\s,;])(?:xóa|xoá|bỏ|không)\s+chữ(?=$|[\s,;.!])/i;
  const label = /(?:^|[\s,;])(?:chữ(?:\s+trên\s+nắp)?|label|text)(?=$|[\s=:"“'‘])\s*(?:(?:thành|là|=|:)\s*)?/i;
  const prefix = text.match(label);
  if (clear.test(text)) {
    if (literal) throw labelError();
    text = text.replace(clear, " ");
    next.label = ""; recognized = true;
  } else if (prefix) {
    const tail = text.slice(prefix.index! + prefix[0].length);
    const token = literal?.token ?? tail.match(/^[^\s,;.!]+/)?.[0];
    if (!token || !tail.startsWith(token)) throw labelError();
    const rest = tail.slice(token.length);
    // Prevent a multi-word name from becoming just its first word.
    const nextField = new RegExp("^[\\s,;]+(?:(?:" + Object.values(fields).join("|") +
      ")\\s*(?:[=:]|là|thành)?\\s*-?\\d|-?\\d+(?:[.,]\\d+)?\\s*[x×*])", "i");
    if (!/^[.!]?$/.test(rest.trim()) && !nextField.test(rest)) throw labelError();
    next.label = literal?.value ?? labelValue(token);
    // Remove both the marker and the literal before checking units or dimensions.
    text = text.slice(0, prefix.index) + " " + rest;
    recognized = true;
  } else if (literal) throw labelError();
  if (label.test(text)) throw labelError();

  const num = (v: string) => Number(v.replace(",", "."));
  const scalar = "(-?\\d+(?:[.,]\\d+)?)";
  const units = "(?:\\s*mm)?(?=$|[\\s,;.!])";
  if (/\d\s*(cm|inches|inch|in|m|")(?=$|[\s,;.!])/i.test(text)) {
    throw new Error("Mẫu này chỉ nhận đơn vị mm.");
  }
  const dims = text.match(new RegExp(scalar + "\\s*[x×*]\\s*" + scalar + "\\s*[x×*]\\s*" + scalar + units, "i"));
  if (dims) {
    [next.width, next.depth, next.height] = dims.slice(1).map(num) as [number, number, number];
    recognized = true;
  }
  for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
    const field = new RegExp("(?:^|[\\s,;])(?:" + fields[key] + ")\\s*(?:[=:]|là|thành)?\\s*" + scalar + units, "i");
    const match = text.match(field);
    if (match) { next[key] = num(match[1]!); recognized = true; }
  }
  if (!recognized && !/^(?:tạo\s+)?(?:mẫu\s+)?(?:vỏ\s+)?clicker(?:\s+mới)?[.!]?$/i.test(text)) {
    throw new Error("Ví dụ: Tạo clicker 32x30x10 mm, lỗ switch 14 mm, thành 2 mm, chữ DEMO.");
  }
  return next;
}

export function pitch(s: ClickerSpec): number {
  if (!s.label) return 0;
  return Math.min(2, (s.width - 2 * s.wall - 2) / (4 * s.label.length - 1),
    (s.depth - 2 * s.wall - 2) / 5);
}

export function validateSpec(s: ClickerSpec): string[] {
  if (!s || typeof s !== "object") return ["Thiếu thông số mẫu."];
  const errors: string[] = [];
  const check = (x: number, name: string, lo: number, hi: number) => {
    if (!Number.isFinite(x) || x < lo || x > hi) errors.push(name + ": " + lo + "–" + hi + " mm.");
  };
  check(s.width, "Chiều rộng", 10, 200);
  check(s.depth, "Chiều sâu", 10, 200);
  check(s.height, "Chiều cao", 1, 100);
  check(s.wall, "Độ dày", 0.8, 12);
  check(s.switchCutout, "Lỗ switch", 4, 100);
  if (s.switchCutout + 2 * s.wall > Math.min(s.width, s.depth)) {
    errors.push("Lỗ switch không đủ khoảng hở: mỗi bên phải chừa ít nhất một độ dày thành.");
  }
  if (typeof s.label !== "string" || !/^[A-Z0-9]{0,8}$/.test(s.label)) {
    errors.push("Chữ nổi: tối đa 8 ký tự A–Z hoặc 0–9, không dấu cách.");
  } else if (s.label && pitch(s) < 0.8) {
    errors.push("Nắp quá nhỏ cho dòng chữ. Giảm số ký tự hoặc tăng kích thước.");
  }
  return errors;
}

// Five octal rows per character. Each raised dot is integral to the cap mesh.
export const FONT: Record<string, string> = {
  A:"25755", B:"65656", C:"34443", D:"65556", E:"74647", F:"74644",
  G:"34553", H:"55755", I:"72227", J:"11152", K:"55655", L:"44447",
  M:"57755", N:"57775", O:"25552", P:"65644", Q:"25573", R:"65655",
  S:"34216", T:"72222", U:"55557", V:"55552", W:"55775", X:"55255",
  Y:"55222", Z:"71247", 0:"75557", 1:"26227", 2:"71247", 3:"71317",
  4:"55711", 5:"74617", 6:"34757", 7:"71122", 8:"75757", 9:"75716",
};
export type Point = [number, number, number];
type Loop = [number, number, number, number];

/** Shared by the viewport and the 3MF writer; every quad is planar and convex. */
export type PartMesh = { vertices: Point[]; quads: Loop[] };

class Mesh {
  ids = new Map<string, number>();
  vertices: Point[] = [];
  quads: Loop[] = [];

  vertex(p: Point): number {
    const [x, y, z] = p.map(n => Math.round(n * 1e6) / 1e6);
    const key = [x,y,z].join(",");
    const found = this.ids.get(key);
    if (found !== undefined) return found;
    const id = this.vertices.length;
    this.ids.set(key, id);
    this.vertices.push([x,y,z]);
    return id;
  }

  ring(x: number, y: number, x1: number, y1: number, z: number): Loop {
    return [this.vertex([x,y,z]), this.vertex([x1,y,z]),
      this.vertex([x1,y1,z]), this.vertex([x,y1,z])];
  }

  quad(a: number, b: number, c: number, d: number) {
    this.quads.push([a,b,c,d]);
  }

  // Join two CCW loops, optionally selecting only exposed sides.
  join(a: Loop, b: Loop, sides = [true, true, true, true]) {
    sides.forEach((on, i) => {
      const j = (i + 1) % 4;
      if (on) this.quad(a[i]!, a[j]!, b[j]!, b[i]!);
    });
  }

  xml(id: number, name: string) {
    const triangle = (a: number, b: number, c: number) =>
      '<triangle v1="' + a + '" v2="' + b + '" v3="' + c + '"/>';
    const vertices = this.vertices.map(([x,y,z]) =>
      '<vertex x="' + x + '" y="' + y + '" z="' + z + '"/>');
    const triangles = this.quads.map(([a,b,c,d]) => triangle(a,b,c) + triangle(a,c,d));
    return '<object id="' + id + '" type="model" name="' + name + '"><mesh><vertices>' +
      vertices.join("") + '</vertices><triangles>' + triangles.join("") +
      '</triangles></mesh></object>';
  }
}

function base(s: ClickerSpec) {
  const m = new Mesh();
  const { width:w, depth:d, height:h, switchCutout:c } = s;
  const a = (w-c)/2, b = (d-c)/2;
  const outer = m.ring(0,0,w,d,0), top = m.ring(0,0,w,d,h);
  const hole = m.ring(a,b,a+c,b+c,0), rim = m.ring(a,b,a+c,b+c,h);
  m.join(outer,top); m.join(top,rim); m.join(rim,hole); m.join(hole,outer);
  return m;
}

function cap(s: ClickerSpec) {
  const m = new Mesh();
  const w = s.width - 2*s.wall, d = s.depth - 2*s.wall, h = s.wall;
  const left = s.width + 5, cols = 4*s.label.length - 1;
  const step = pitch(s);
  const axis = (span: number, count: number) => s.label
    ? [0, ...Array.from({length:count+1}, (_,i) => (span - count*step)/2 + i*step), span]
    : [0, span];
  const xs = axis(w,cols).map(x => x + left), ys = axis(d,5);
  for (let j=0; j<ys.length-1; j++) {
    for (let i=0; i<xs.length-1; i++) {
      const a=xs[i]!, b=ys[j]!, c=xs[i+1]!, e=ys[j+1]!;
      const bottom=m.ring(a,b,c,e,0), top=m.ring(a,b,c,e,h);
      m.quad(bottom[3],bottom[2],bottom[1],bottom[0]);
      m.join(bottom,top,[j===0, i===xs.length-2, j===ys.length-2, i===0]);
      const col=(i-1)%4, letter=s.label[Math.floor((i-1)/4)];
      const row = letter ? FONT[letter]?.[5-j] : undefined;
      if (col>=0 && col<3 && row && (Number(row) & (4 >> col))) {
        const pad = 0.1;
        const inset=m.ring(a+pad,b+pad,c-pad,e-pad,h);
        const dot=m.ring(a+pad,b+pad,c-pad,e-pad,h+0.6);
        m.join(top,inset); m.join(inset,dot); m.quad(...dot);
      } else m.quad(...top);
    }
  }
  return m;
}

// Three fixed ASCII OPC parts; uncompressed ZIP, no clocks or platform APIs.
function zip(parts: Record<string,string>): Uint8Array {
  const out: number[] = [], directory: number[] = [];
  const word = (buf: number[], n: number) => { buf.push(n & 255, (n >>> 8) & 255); };
  const dword = (buf: number[], n: number) => { word(buf,n); word(buf,n>>>16); };
  const ascii = (buf: number[], str: string) => {
    for (let i=0; i<str.length; i++) buf.push(str.charCodeAt(i));
  };
  for (const [name, data] of Object.entries(parts)) {
    const offset = out.length;
    let crc = -1;
    for (let i=0; i<data.length; i++) {
      crc ^= data.charCodeAt(i);
      for (let b=0; b<8; b++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    const header: number[] = [];
    for (const v of [20,0,0,0,33]) word(header,v);
    for (const v of [~crc, data.length, data.length]) dword(header,v);
    word(header,name.length); word(header,0);
    dword(out,0x04034b50); out.push(...header); ascii(out,name); ascii(out,data);
    dword(directory,0x02014b50); word(directory,20); directory.push(...header);
    for (const v of [0,0,0]) word(directory,v);
    dword(directory,0); dword(directory,offset); ascii(directory,name);
  }
  const start=out.length, count=Object.keys(parts).length;
  out.push(...directory);
  dword(out,0x06054b50);
  for (const v of [0,0,count,count]) word(out,v);
  dword(out,directory.length); dword(out,start); word(out,0);
  return new Uint8Array(out);
}

export function buildMeshes(spec: ClickerSpec): [Mesh, Mesh] {
  const errors = validateSpec(spec);
  if (errors.length) throw new Error(errors.join(" "));
  return [base(spec), cap(spec)];
}

export function to3mf(spec: ClickerSpec): Uint8Array {
  const [body, lid] = buildMeshes(spec);
  return zip({
    "[Content_Types].xml": '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
    "_rels/.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="r1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model"/></Relationships>',
    "3D/3dmodel.model": '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>' +
      body.xml(1,"Base") + lid.xml(2,"Cap") +
      '</resources><build><item objectid="1"/><item objectid="2"/></build></model>',
  });
}

