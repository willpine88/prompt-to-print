import { validateSpec, type ClickerSpec } from "./model";

const endpoint = "http://127.0.0.1:43127/v1/propose";
const fields = {
  width: "Rộng", depth: "Sâu", height: "Cao",
  wall: "Thành", switchCutout: "Lỗ switch", label: "Chữ",
};
const keys = Object.keys(fields) as (keyof ClickerSpec)[];
type Reply = { kind: "proposal"; spec: ClickerSpec } | { kind: "clarify"; question: string };

// Only these messages may cross from the network layer to the UI.
export class BridgeError extends Error {}
const malformed = () => new BridgeError("Phản hồi không hợp lệ. Mẫu vẫn giữ nguyên.");

function exact(value: unknown, names: string[]): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).length === names.length && names.every(k => Object.hasOwn(value, k));
}

function assertSpec(value: unknown): asserts value is ClickerSpec {
  if (!exact(value, keys) || validateSpec(value as ClickerSpec).length) throw malformed();
}

export function changes(before: ClickerSpec, after: ClickerSpec): string {
  return keys.filter(k => before[k] !== after[k]).map(k =>
    fields[k] + ": " + (before[k] || "trống") + " → " + (after[k] || "trống")
      + (k === "label" ? "" : " mm")).join("\n");
}

// Refuse redirects and cap the decoded body, including chunked responses.
async function readReply(response: Response): Promise<Reply> {
  if (response.status === 401 || response.status === 403) {
    throw new BridgeError("Mã phiên không đúng. Dán lại mã từ Agent Bridge.");
  }
  if (response.status !== 200) throw new BridgeError("Agent Bridge báo lỗi. Mẫu vẫn giữ nguyên.");
  if (response.redirected || !/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")
      || !response.body) throw malformed();
  const bytes = new Uint8Array(4096);
  let size = 0;
  for await (const part of response.body) {
    if (size + part.length > bytes.length) throw malformed();
    bytes.set(part, size);
    size += part.length;
  }
  let data: unknown;
  try {
    data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size)));
  } catch { throw malformed(); }
  if (exact(data, ["kind", "spec"]) && data.kind === "proposal") {
    assertSpec(data.spec);
    return { kind: "proposal", spec: data.spec };
  }
  if (exact(data, ["kind", "question"]) && data.kind === "clarify" && typeof data.question === "string"
      && data.question.trim() && data.question.length <= 240
      && !/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/.test(data.question)) {
    return { kind: "clarify", question: data.question.trim() };
  }
  throw malformed();
}

export async function requestProposal(
  text: string, current: ClickerSpec, code: string, signal: AbortSignal,
): Promise<Reply> {
  const prompt = text.trim(), token = code.trim();
  if (!prompt || prompt.length > 512) throw new BridgeError("Nhập yêu cầu từ 1 đến 512 ký tự.");
  if (!/^[0-9a-f]{32}$/.test(token)) throw new BridgeError("Dán mã phiên 32 ký tự từ Agent Bridge, không dùng API key.");
  assertSpec(current); // Never forward extra data, even from a tampered draft.
  const deadline = AbortSignal.timeout(32_000);
  try {
    const response = await fetch(endpoint, {
      method: "POST", redirect: "error", signal: AbortSignal.any([signal, deadline]),
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ prompt, current }),
    });
    return await readReply(response);
  } catch (error) {
    if (signal.aborted) throw new BridgeError("Đã dừng chờ. Mẫu vẫn giữ nguyên.");
    if (deadline.aborted) throw new BridgeError("Đã hết thời gian chờ Agent Bridge.");
    if (error instanceof BridgeError) throw error;
    throw new BridgeError("Không kết nối được Agent Bridge. Hãy kiểm tra dịch vụ trên máy.");
  }
}
