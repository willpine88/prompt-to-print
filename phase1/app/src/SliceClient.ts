import { validateSpec, type ClickerSpec } from "./model";

const endpoint = "http://127.0.0.1:43128/v1/slice";
const profile = "Bambu Lab A2L 0.4 nozzle";
const processPreset = "0.20mm Standard @BBL A2L";
const material = "Bambu PLA Basic @BBL A2L 0.4 nozzle";
export type Sample = { z: number; lines: [number, number, number, number][] };
export type SliceResult = {
  kind: "sliced"; filename: string; path: string; sha256: string;
  seconds: number | null; grams: number | null; layers: number;
  profile: typeof profile; process: typeof processPreset; material: typeof material;
  plate: 1; verified: true; preview: Sample[];
};

export class SliceError extends Error {}
const messages: Record<string, string> = {
  BAD_REQUEST: "Kiểm tra lại thông số mô hình trước khi cắt lớp.",
  AUTH: "Mã phiên cắt lớp không đúng. Dán lại mã từ dịch vụ cắt lớp.",
  PROFILE: "Sai cấu hình máy, đầu phun, vật liệu hoặc quy trình. Kiểm tra lại bộ cấu hình A2L trên máy.",
  BUSY: "Dịch vụ đang cắt mẫu khác. Hãy chờ rồi thử lại.",
  OVERBED: "Mẫu vượt vùng in hoặc chạm vùng cấm của A2L. Hãy giảm kích thước.",
  UNAVAILABLE: "Dịch vụ chưa sẵn sàng. Kiểm tra Bambu Studio và bộ cấu hình A2L.",
  TIMEOUT: "Quá thời gian chờ cắt lớp. Kiểm tra dịch vụ trước khi thử lại.",
  CANCELLED: "Đã dừng chờ cắt lớp.",
  SLICE_FAILED: "Không cắt được mẫu. Kiểm tra thông số và nhật ký dịch vụ cắt lớp.",
  INVALID_PLATE: "Gói in không hợp lệ. Cần cắt lại trước khi bàn giao.",
};
const malformed = () => new SliceError("Không xác minh được kết quả cắt lớp. Mẫu vẫn được giữ nguyên.");

function exact(value: unknown, fields: string[]): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).length === fields.length && fields.every(f => Object.hasOwn(value, f));
}
function within(value: unknown, max: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max;
}

function validSample(value: unknown): value is Sample {
  return exact(value, ["z", "lines"]) && within(value.z, 325) && value.z > 0
    && Array.isArray(value.lines) && value.lines.length > 0 && value.lines.length <= 500
    && value.lines.every(line => Array.isArray(line) && line.length === 4
      && line.every((n, i) => within(n, i % 2 ? 320 : 330)));
}

function validPath(path: unknown, name: unknown): boolean {
  if (typeof name !== "string" || !/^ptp-[a-f0-9]{32}\.gcode\.3mf$/.test(name)
      || typeof path !== "string" || path.length > 4096 || /[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/.test(path)) return false;
  const normalized = path.replaceAll("\\", "/");
  return /^(?:[a-zA-Z]:)?\/(?!\/)/.test(normalized) && !/(?:^|\/)\.{1,2}\//.test(normalized)
    && normalized.endsWith("/PromptToPrint/slices/" + name);
}

function validResult(value: unknown): value is SliceResult {
  if (!exact(value, ["kind", "filename", "path", "sha256", "seconds", "grams", "layers",
      "profile", "process", "material", "plate", "verified", "preview"])) return false;
  return value.kind === "sliced" && value.verified === true && value.plate === 1
    && value.profile === profile && value.process === processPreset && value.material === material
    && validPath(value.path, value.filename)
    && typeof value.sha256 === "string" && /^[0-9a-f]{64}$/.test(value.sha256)
    && (value.seconds === null || within(value.seconds, 31_536_000))
    && (value.grams === null || within(value.grams, 100_000))
    && within(value.layers, 10_000) && Number.isInteger(value.layers) && value.layers > 0
    && Array.isArray(value.preview) && value.preview.length <= Math.min(20, value.layers)
    && value.preview.every(validSample)
    && value.preview.every((sample, i, all) => i === 0 || all[i - 1].z < sample.z);
}

// Bound chunked replies as well as ordinary JSON. Never show remote strings as instructions.
async function readResult(response: Response): Promise<SliceResult> {
  if (response.redirected) throw malformed();
  if (response.status === 401 || response.status === 403) throw new SliceError(messages.AUTH);
  if (!/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "") || !response.body) throw malformed();
  const buffer = new Uint8Array(response.status === 200 ? 1024 * 1024 : 4096);
  let used = 0;
  for await (const part of response.body) {
    if (used + part.length > buffer.length) throw malformed();
    buffer.set(part, used);
    used += part.length;
  }
  let data: unknown;
  try { data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, used))); }
  catch { throw malformed(); }
  if (response.status === 200 && validResult(data)) return data;
  if (response.status !== 200 && exact(data, ["code", "error"]) && typeof data.code === "string"
      && Object.hasOwn(messages, data.code)) throw new SliceError(messages[data.code]);
  throw malformed();
}

export async function requestSlice(
  spec: ClickerSpec, selected: string, code: string, signal: AbortSignal,
): Promise<SliceResult> {
  const token = code.trim();
  if (selected !== "a2l-04-pla-020") throw new SliceError(messages.PROFILE);
  if (!exact(spec, ["width", "depth", "height", "wall", "switchCutout", "label"])
      || validateSpec(spec).length) throw new SliceError(messages.BAD_REQUEST);
  if (!/^[0-9a-f]{32}$/.test(token)) throw new SliceError("Dán mã phiên 32 ký tự từ dịch vụ cắt lớp, không dùng mã Agent.");
  const deadline = AbortSignal.timeout(100_000);
  try {
    const response = await fetch(endpoint, {
      method: "POST", redirect: "error", signal: AbortSignal.any([signal, deadline]),
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ spec, profile: selected }),
    });
    return await readResult(response);
  } catch (error) {
    if (signal.aborted) throw new SliceError(messages.CANCELLED);
    if (deadline.aborted) throw new SliceError(messages.TIMEOUT);
    if (error instanceof SliceError) throw error;
    throw new SliceError("Không kết nối được dịch vụ cắt lớp trên máy. Kiểm tra cổng 43128.");
  }
}
