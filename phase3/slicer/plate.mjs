import { createHash } from "node:crypto";
import { crc32, inflateRawSync } from "node:zlib";
import { check, SliceError, MODEL, MACHINE, PROCESS, MATERIAL, VERSION, BED, TEMPLATES } from "./profiles.mjs";

const MiB = 1024 * 1024;
export const ARCHIVE_LIMIT = 64 * MiB;
const decode = bytes => new TextDecoder("utf-8", {fatal: true}).decode(bytes);

// Narrow reader for fresh, trusted-engine outputs only. We never extract paths
// to disk or accept arbitrary archives from the network. No ZIP64/encryption.
function parts(zip) {
  const end = zip.length - 22;
  const u16 = i => zip.readUInt16LE(i), u32 = i => zip.readUInt32LE(i);
  check(end > 0 && zip.length <= ARCHIVE_LIMIT && u32(end) === 0x06054b50 &&
    u32(end + 4) === 0 && u16(end + 20) === 0);
  const count = u16(end + 10), start = u32(end + 16);
  check(count > 0 && count <= 80 && count === u16(end + 8) && start + u32(end + 12) === end);
  const entries = new Map();
  let pos = start, total = 0, previousEnd = 0;
  for (let n = 0; n < count; n++) {
    check(pos + 46 <= end && u32(pos) === 0x02014b50);
    const flags = u16(pos + 8), method = u16(pos + 10), crc = u32(pos + 16);
    const packed = u32(pos + 20), size = u32(pos + 24), length = u16(pos + 28), local = u32(pos + 42);
    const name = decode(zip.subarray(pos + 46, pos + 46 + length));
    check(name && length <= 256 && !name.includes("\\") && !name.startsWith("/") &&
      !name.split("/").includes("..") && !entries.has(name) && !(flags & ~0x808) &&
      (method === 8 || method === 0) && local >= previousEnd && u32(local) === 0x04034b50 &&
      u16(local + 6) === flags && u16(local + 8) === method && u16(local + 26) === length &&
      decode(zip.subarray(local + 30, local + 30 + length)) === name);
    const offset = local + 30 + length + u16(local + 28);
    previousEnd = offset + packed;
    total += size;
    check(previousEnd <= start && total <= 96 * MiB && size <= (name === "Metadata/plate_1.gcode" ? 64 : 8) * MiB);
    const raw = zip.subarray(offset, previousEnd);
    const data = method === 0 ? raw : inflateRawSync(raw, {maxOutputLength: Math.max(size, 1)});
    check(data.length === size && crc32(data) === crc);
    entries.set(name, data);
    pos += 46 + length + u16(pos + 30) + u16(pos + 32);
  }
  check(pos === end && [...entries.keys()].filter(name => /\.gcode$/i.test(name)).length === 1);
  return (key, limit = MiB) => {
    const data = entries.get("Metadata/" + key);
    check(data?.length && data.length <= limit);
    return data;
  };
}

export function metadata(xml, names) {
  const one = (regex, text = xml) => {
    const matches = [...text.matchAll(regex)];
    check(matches.length === 1);
    return matches[0][1];
  };
  check(one(/<header_item key="X-BBL-Client-Version" value="([^"]+)"\/>/g) === VERSION);
  const plate = one(/<plate>([\s\S]*?)<\/plate>/g);
  const fields = new Map();
  for (const [,key,value] of plate.matchAll(/<metadata key="([^"]+)" value="([^"]*)"\/>/g)) {
    check(!fields.has(key));
    fields.set(key, value);
  }
  check(fields.get("index") === "1" && fields.get("outside") === "false" &&
    fields.get("nozzle_diameters") === "0.4" && ["","N9"].includes(fields.get("printer_model_id")));
  const objects = [...plate.matchAll(/<object identify_id="(\d+)" name="([^"]+)" skipped="false" \/>/g)];
  check(objects.length === names.length && (plate.match(/<object /g) || []).length === names.length &&
    names.every(name => objects.some(([, , actual]) => actual === name)));
  const ids = new Set(objects.map(m => m[1]));
  check(ids.size === names.length);
  for (const [,warning] of plate.matchAll(/<warning msg="([^"]+)"/g))
    check(warning === "not_support_traditional_timelapse");
  const filament = one(/<filament ([^>]+)\/>/g, plate);
  check(filament.includes('tray_info_idx="GFA00"') && filament.includes('type="PLA"') &&
    filament.includes('used_for_object="true"'));
  function estimate(v, integral = false) {
    if (v === undefined || v === "") return null;
    check(/^\d+(\.\d+)?$/.test(v) && Number(v) > 0 && Number(v) < 1e8 &&
      (!integral || Number.isSafeInteger(Number(v))));
    return Number(v);
  }
  // Plate totals already include filament use; never add the tower a second time.
  const grams = estimate(fields.get("weight")) ?? estimate(filament.match(/\bused_g="([^"]*)"/)?.[1]);
  return {ids, grams, seconds:estimate(fields.get("prediction"), true)};
}

function sampled(items, limit) {
  if (items.length <= limit) return items;
  return Array.from({length:limit}, (_,i) => items[Math.round(i * (items.length - 1) / (limit - 1))]);
}

// Only the pinned preset's straight model extrusions (absolute XYZ, relative E).
// Not a general G-code interpreter. Ignore start/purge, travel, wipes and parking.
export function toolpath(text, ids) {
  check(text.includes("; BambuStudio " + VERSION) && text.includes("; EXECUTABLE_BLOCK_END"));
  const layers = Number(text.match(/^; total layer number: (\d+)\r?$/m)?.[1]);
  const first = text.indexOf("; CHANGE_LAYER"), last = text.indexOf("; MACHINE_END_GCODE_START", first);
  check(layers >= 1 && layers <= 600 && first > 0 && last > first);
  const wanted = new Set(sampled(Array.from({length:layers},(_,i) => i + 1),20));
  const preview = [], drawn = new Set();
  let current = 0, x, y, z = 0, object, segments = [];
  function flush() {
    if (!current) return;
    check(segments.length > 0);
    if (wanted.has(current)) preview.push({z,lines:sampled(segments,500)});
    segments = [];
  }
  for (const [line] of text.slice(first,last).matchAll(/[^\r\n]+/g)) {
    if (line.startsWith("; Z_HEIGHT: ")) {
      flush();
      const next = Number(line.slice(12));
      check(next > z && next <= 325 && ++current <= layers);
      z = next;
      object = undefined;
      continue;
    }
    if (line.startsWith("; OBJECT_ID: ")) {
      object = line.slice(13).trim();
      check(ids.has(object));
      continue;
    }
    check(!/^(?:G91|M82)\b/.test(line));
    if (!/^G[01] /.test(line)) continue;
    const px = x, py = y;
    let e = 0;
    for (const [,axis,value] of line.split(";",1)[0].matchAll(/ ([XYE])(-?[\d.]+)/g)) {
      if (axis === "X") x = Number(value);
      if (axis === "Y") y = Number(value);
      if (axis === "E") e = Number(value);
    }
    if (!object || !(e > 0) || (px === x && py === y)) continue;
    check(px >= 0 && px <= 330 && x >= 0 && x <= 330 &&
      py >= 0 && py <= 320 && y >= 0 && y <= 320 && segments.length < 100000);
    segments.push([px,py,x,y]);
    drawn.add(object);
  }
  flush();
  check(current === layers && drawn.size === ids.size && preview.length === wanted.size);
  return {layers,preview};
}

export function inspectPlate(zip, machine, names) {
  try {
    const get = parts(zip);
    const conf = JSON.parse(decode(get("project_settings.config")));
    const only = (a,v) => Array.isArray(a) && a.length === 1 && a[0] === v;
    check(conf.printer_model === MODEL && conf.printer_settings_id === MACHINE && conf.print_settings_id === PROCESS &&
      only(conf.filament_settings_id, MATERIAL) && only(conf.filament_ids, "GFA00") && only(conf.filament_type, "PLA") &&
      only(conf.nozzle_diameter, "0.4") && conf.layer_height === "0.2" && conf.curr_bed_type === BED &&
      conf.enable_arc_fitting === "0" && conf.use_relative_e_distances === "1" &&
      conf.printable_height === "325" && JSON.stringify(conf.printable_area) === JSON.stringify(machine.printable_area) &&
      Array.isArray(conf.bed_exclude_area) && conf.bed_exclude_area.length === 0 &&
      TEMPLATES.every(key => machine[key] && conf[key] === machine[key]), "PROFILE");
    const {ids, grams, seconds} = metadata(decode(get("slice_info.config", 128 * 1024)),names);
    const gcode = get("plate_1.gcode",64 * MiB);
    // Vendor checksum for format consistency only. SHA-256 protects the exported archive identity.
    check(createHash("md5").update(gcode).digest("hex") === decode(get("plate_1.gcode.md5",32)).toLowerCase());
    return {grams,seconds,...toolpath(decode(gcode),ids)};
  } catch (error) {
    if (error instanceof SliceError) throw error;
    throw new SliceError("INVALID_PLATE");
  }
}
