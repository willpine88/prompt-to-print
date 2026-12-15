/** Factory files are inputs, not bundled assets. Fingerprints from v02.09.02.65. */
import { createHash } from "node:crypto";
import { lstat, open, realpath } from "node:fs/promises";
import { basename, dirname, isAbsolute, join } from "node:path";

export const VERSION = "02.09.02.65", PROFILE = "a2l-04-pla-020";
export const MODEL = "Bambu Lab A2L", MACHINE = MODEL + " 0.4 nozzle";
export const PROCESS = "0.20mm Standard @BBL A2L", MATERIAL = "Bambu PLA Basic @BBL A2L 0.4 nozzle";
export const BED = "Textured PEI Plate";
export const TEMPLATES = ["machine_start_gcode", "machine_end_gcode", "layer_change_gcode", "time_lapse_gcode", "change_filament_gcode"];
export const sha256 = data => createHash("sha256").update(data).digest("hex");

const messages = {
  BAD_REQUEST: "Thông số mẫu hoặc yêu cầu cắt lớp không hợp lệ.",
  AUTH: "Kiểm tra mã phiên cắt lớp.",
  PROFILE: "Cần đúng Bambu Studio 02.09.02.65 và bộ cấu hình gốc A2L 0.4 / Standard 0.20 / PLA Basic.",
  BUSY: "Đang cắt lớp một mẫu khác.",
  OVERBED: "Bố trí thân và nắp vượt bàn in A2L (330 × 320 × 325 mm). Giảm kích thước mẫu.",
  UNAVAILABLE: "Chưa tìm thấy Bambu Studio. Kiểm tra PTP_BAMBU_STUDIO trên máy này.",
  TIMEOUT: "Cắt lớp vượt thời gian chờ.",
  CANCELLED: "Đã hủy cắt lớp.",
  SLICE_FAILED: "Không tạo được tệp cắt lớp. Kiểm tra Bambu Studio và dung lượng ổ đĩa.",
  INVALID_PLATE: "Không xác minh được một bàn in đủ chi tiết và đường chạy hợp lệ.",
};
export class SliceError extends Error {
  constructor(code) { super(messages[code]); this.code = code; }
}

export function check(ok, code = "INVALID_PLATE") {
  if (!ok) throw new SliceError(code);
}

// Private job files and system resources only. Never follow a final symlink,
// accept a device, or allocate based on an unbounded file size.
async function bounded(path, maxBytes, code, digestOnly = false) {
  const stat = await lstat(path);
  check(stat.isFile() && stat.size > 0 && stat.size <= maxBytes, code);
  const file = await open(path, "r");
  try {
    const current = await file.stat();
    check(current.isFile() && current.ino === stat.ino && current.size === stat.size, code);
    const hash = digestOnly && createHash("sha256");
    const bytes = Buffer.allocUnsafe(digestOnly ? 65536 : stat.size);
    for (let offset = 0; offset < stat.size;) {
      const at = digestOnly ? 0 : offset;
      const {bytesRead} = await file.read(bytes, at, Math.min(bytes.length - at, stat.size - offset), offset);
      check(bytesRead, code);
      if (hash) hash.update(bytes.subarray(0, bytesRead));
      offset += bytesRead;
    }
    check((await file.stat()).size === stat.size, code);
    return hash ? hash.digest("hex") : bytes;
  } finally { await file.close(); }
}
export const readBounded = (path, max, code = "INVALID_PLATE") => bounded(path, max, code);

// Only these exact resources may be opened, even for parent or include names.
// CRLF -> LF is the sole normalization; Windows ZIP and Ubuntu AppImage match.
const hashes = {
  "machine/Bambu Lab A2L": "ea8df607a12b52f84de220484fa5a21b0759a99a518e514b9af5bac2872af839",
  "machine/Bambu Lab A2L 0.4 nozzle": "7fb8a097acaf14bbca12f3a9cfc3014b595461f36064a49222cbf9c107bbd4c8",
  "machine/fdm_bbl_3dp_001_common": "f911d4012d803184927b48d149eb18e30e98317109424ecc988caeb9c204504a",
  "machine/fdm_machine_common": "782c83af59730a7a5fdcbc08436695aaea493337f39df47efb4d270637635de1",
  "machine/Bambu Lab A2L 0.4 nozzle template machine_start_gcode": "dcc586109888f3eb5c6714e03c6d5589b7c014adb1f592e33a470ec218eb75f2",
  "machine/Bambu Lab A2L 0.4 nozzle template machine_end_gcode": "5eb6e2b29fb5705931987c850da7b8280a1e717f1bdf38f4ca26ffb095ab52ef",
  "machine/Bambu Lab A2L 0.4 nozzle template layer_change_gcode": "2f421b79893770acfda71e3c64c7edd08b3da280a91793343f8f7cda2a3e93f8",
  "machine/Bambu Lab A2L 0.4 nozzle template time_lapse_gcode": "a6262e160e87e6895a6928956cb8b5ddad2be5e0d6689df882a4c40dc41d81dd",
  "machine/Bambu Lab A2L 0.4 nozzle template change_filament_gcode": "a77babb791ba6b66b54ec0baa3482dfa5228e645df04c685720e35a29a370411",
  "process/0.20mm Standard @BBL A2L": "a8f1594d3cbfb5385c598e53a1652ea3753e1ed46688b7f9d331c5b36935334e",
  "process/fdm_process_single_0.20": "cdda8d56d67f62a0faa892cb6efc605ebb5c745bf742f6ead4daaeb6627c182a",
  "process/fdm_process_single_common": "ab61a7038b19e6d0de7cf481e9a489613cbeae6bb7ab04644e9a55c0bdc1a6ab",
  "process/fdm_process_common": "86a47b3f695f27e99510da9dce36e023657532a75987402a3a8120fa285c2c28",
  "filament/Bambu PLA Basic @BBL A2L 0.4 nozzle": "94d524fa3d65facb648c7856a11d7ed4ff83c1a1f8d26539d5e321566fa1d4f4",
  "filament/Bambu PLA Basic @base": "323f1054521c15ad53e39550d1a9c49e8d3d775e443cceb8a9bed7770701f586",
  "filament/fdm_filament_pla": "b0a19e781fa8fecaeb983ed25e3e3f46a0f7f5e27402e450872e0ad3e5ce3030",
  "filament/fdm_filament_common": "7a4c47c527df67bef600e4e0cfb07c3dfc57f3beb70b4040f1a84c049e9b0536"
};

export async function factory(root) {
  async function load(kind, name) {
    const key = kind + "/" + name;
    check(Object.hasOwn(hashes, key), "PROFILE");
    const bytes = await readBounded(join(root, key + ".json"), 128 * 1024, "PROFILE");
    const text = new TextDecoder("utf-8", {fatal:true}).decode(bytes).replaceAll("\r\n", "\n");
    check(sha256(text) === hashes[key], "PROFILE");
    const item = JSON.parse(text);
    check(item.name === name, "PROFILE");
    return item;
  }
  async function flatten(kind, name) {
    const {inherits, include = [], ...leaf} = await load(kind, name);
    check(leaf.type === kind && leaf.from === "system", "PROFILE");
    const config = inherits ? await flatten(kind, inherits) : {};
    for (const template of include) {
      const field = TEMPLATES.find(key => template === MACHINE + " template " + key);
      check(kind === "machine" && field, "PROFILE");
      const included = await load(kind, template);
      check(typeof included[field] === "string" && included[field], "PROFILE");
      config[field] = included[field]; // not the template's name or instantiation flag
    }
    return Object.assign(config, leaf); // leaf arrays replace, not append to, inherited arrays
  }
  const model = await load("machine", MODEL);
  const machine = await flatten("machine", MACHINE);
  const process = await flatten("process", PROCESS);
  const filament = await flatten("filament", MATERIAL);
  check(model.model_id === "N9" && model.default_bed_type === BED &&
    machine.default_print_profile === PROCESS && machine.default_filament_profile[0] === MATERIAL &&
    machine.nozzle_diameter[0] === "0.4" && machine.bed_exclude_area.length === 0 &&
    machine.include === undefined && TEMPLATES.every(k => machine[k].includes("A2L")) &&
    process.layer_height === "0.2" && process.compatible_printers.includes(MACHINE) &&
    filament.filament_id === "GFA00" && filament.compatible_printers.includes(MACHINE), "PROFILE");
  machine.printer_settings_id = MACHINE;
  machine.curr_bed_type = model.default_bed_type;
  process.print_settings_id = PROCESS;
  filament.filament_settings_id = [MATERIAL];
  return {machine, process, filament};
}

const linux = "d9d073091031c82201561d8a1cae0d834817239fc31f2cf36131b12e2495d02f";
const windows = "e8b885eed963125292b0bbfa55027b1fa9128877713910d37fc97ca761293778";
const dll = "9f918a948a0590cee425e3f913cc897401656b3c7c4faa89e4d1ec1726cb36bc";

export async function installation(binary = process.env.PTP_BAMBU_STUDIO) {
  const win = process.platform === "win32";
  check(process.arch === "x64" && (win || process.platform === "linux"), "UNAVAILABLE");
  if (win && !binary) binary = join(process.env.ProgramFiles || "C:\\Program Files", "Bambu Studio", "bambu-studio.exe");
  check(typeof binary === "string" && isAbsolute(binary), "UNAVAILABLE");
  try {
    const exe = await realpath(binary), dir = dirname(exe);
    check(basename(exe) === (win ? "bambu-studio.exe" : "bambu-studio"), "PROFILE");
    const digest = path => bounded(path, 256 * 1024 * 1024, "PROFILE", true);
    check(await digest(exe) === (win ? windows : linux), "PROFILE");
    if (win) check(await digest(join(dir, "BambuStudio.dll")) === dll, "PROFILE");
    const root = join(win ? dir : dirname(dir), "resources", "profiles", "BBL");
    return {exe, presets: await factory(root)};
  } catch (err) {
    if (err instanceof SliceError) throw err;
    throw new SliceError(err.code === "ENOENT" ? "UNAVAILABLE" : "PROFILE");
  }
}
