import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { openAIProvider } from "./openai.mjs";
import { propose, validRequest } from "./propose.mjs";

const host = "127.0.0.1", port = 43127, path = "/v1/propose";
const maxBody = 8192;

function reply(res, status, data) {
  if (res.destroyed) return;
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
    "Connection": "close",
  });
  res.end(JSON.stringify(data));
}

async function readInput(req) {
  const chunks = [];
  let size = 0;
  if (Number(req.headers["content-length"]) > maxBody) return null;
  for await (const chunk of req.iterator({destroyOnReturn: false})) {
    size += chunk.length;
    if (size > maxBody) return null;
    chunks.push(chunk);
  }
  const data = JSON.parse(new TextDecoder("utf-8", {fatal: true}).decode(Buffer.concat(chunks)));
  if (!validRequest(data)) throw new Error("Invalid parameters");
  return data;
}

export function createBridge({pairingCode, provider, timeoutMs = 28000}) {
  if (!/^[0-9a-f]{32}$/.test(pairingCode) || typeof provider !== "function") {
    throw new Error("Missing pairing code or provider");
  }
  const expected = Buffer.from("Bearer " + pairingCode);
  let busy = false;
  const server = createServer({
    headersTimeout: 5000, requestTimeout: 5000, connectionsCheckingInterval: 1000,
    maxHeaderSize: 8192,
  }, async (req, res) => {
    const error = (status, message) => reply(res, status, {error: message});
    if (req.url !== path || req.method !== "POST") return error(404, "Không tìm thấy.");
    if (req.headers.host !== host + ":" + req.socket.localPort || req.headers.origin !== undefined) {
      return error(403, "Chỉ chấp nhận ứng dụng cục bộ.");
    }
    const auth = Buffer.from(req.headers.authorization ?? "");
    if (auth.length !== expected.length || !timingSafeEqual(auth, expected)) {
      return error(401, "Sai mã ghép nối. Kiểm tra cửa sổ Agent.");
    }
    if (!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers["content-type"] ?? "")) {
      return error(415, "Cần gửi JSON.");
    }
    let input;
    try {
      input = await readInput(req);
    } catch {
      return error(400, "Lệnh hoặc thông số hiện tại không hợp lệ.");
    }
    if (!input) return error(413, "Yêu cầu quá lớn.");
    if (busy) return error(429, "Agent đang xử lý lệnh khác.");
    const cancel = new AbortController();
    const deadline = AbortSignal.timeout(timeoutMs);
    const signal = AbortSignal.any([deadline, cancel.signal]);
    res.once("close", () => cancel.abort());
    busy = true;
    try {
      const result = await propose(input, provider, signal);
      reply(res, 200, result);
    } catch {
      // Never forward provider errors, URLs, raw model output or credentials.
      if (deadline.aborted) return error(504, "Agent quá thời gian chờ.");
      return error(502, "Không nhận được đề xuất hợp lệ. Mẫu không thay đổi.");
    } finally {
      busy = false;
    }
  });
  server.maxConnections = 8;
  return server;
}

if (import.meta.main) {
  if (!process.env.OPENAI_API_KEY?.trim()) {
    console.error("Cần OPENAI_API_KEY trong môi trường của Agent, không nhập API key vào ứng dụng.");
    process.exitCode = 1;
  } else if (!process.stdout.isTTY) {
    console.error("Chạy Agent trực tiếp tại terminal riêng để bảo vệ mã ghép nối.");
    process.exitCode = 1;
  } else {
    const pairingCode = randomBytes(16).toString("hex");
    let provider;
    try {
      provider = openAIProvider(process.env.OPENAI_API_KEY, fetch, process.env.PTP_OPENAI_MODEL);
    } catch {
      console.error("PTP_OPENAI_MODEL không hợp lệ. Xem README của Agent.");
      process.exit(1);
    }
    const server = createBridge({pairingCode, provider});
    server.on("error", () => {
      console.error("Không mở được Agent tại " + host + ":" + port + ". Kiểm tra cổng rồi thử lại.");
      process.exitCode = 1;
    });
    server.listen(port, host, () => {
      console.log("Agent OpenAI tại http://" + host + ":" + port + path);
      console.log("Lệnh và 6 thông số sẽ gửi đến OpenAI, có thể phát sinh phí API.");
      console.log("Mã ghép nối phiên này (giữ kín): " + pairingCode);
      console.log("Nhấn Ctrl+C để tắt và hủy mã.");
    });
  }
}
