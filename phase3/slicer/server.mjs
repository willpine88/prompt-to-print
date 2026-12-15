import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { sliceClicker } from "./engine.mjs";
import { installation, SliceError } from "./profiles.mjs";

const host = "127.0.0.1", port = 43128, route = "/v1/slice";
const status = {BAD_REQUEST:400, AUTH:401, PROFILE:422, BUSY:429, OVERBED:422, UNAVAILABLE:503,
  TIMEOUT:504, CANCELLED:408, SLICE_FAILED:502, INVALID_PLATE:502};

function reply(res, code, data) {
  if (res.destroyed) return;
  res.writeHead(code,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",
    "X-Content-Type-Options":"nosniff", Connection:"close"});
  res.end(JSON.stringify(data));
}

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const buf of req.iterator({destroyOnReturn:false})) {
    size += buf.length;
    if (size > 2048) throw new SliceError("BAD_REQUEST");
    chunks.push(buf);
  }
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));
}

export function createSlicer({pairingCode, worker = sliceClicker}) {
  if (!/^[0-9a-f]{32}$/.test(pairingCode)) throw new SliceError("AUTH");
  const expected = Buffer.from("Bearer " + pairingCode);
  let busy = false;
  const server = createServer({
    headersTimeout:5000, requestTimeout:5000, connectionsCheckingInterval:1000, maxHeaderSize:8192
  }, async (req,res) => {
    const fail = (code, http = status[code]) => reply(res,http,{code,error:new SliceError(code).message});
    if (req.method !== "POST" || req.url !== route) return fail("BAD_REQUEST",404);
    if (req.headers.host !== host + ":" + req.socket.localPort || req.headers.origin !== undefined ||
        req.socket.remoteAddress !== host) return fail("AUTH",403);
    const auth = Buffer.from(req.headers.authorization || "");
    if (auth.length !== expected.length || !timingSafeEqual(auth,expected)) return fail("AUTH");
    if (!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers["content-type"] || ""))
      return fail("BAD_REQUEST",415);
    if (Number(req.headers["content-length"]) > 2048) return fail("BAD_REQUEST",413);
    let data;
    try { data = await readBody(req); } catch { return fail("BAD_REQUEST"); }
    if (res.destroyed) return;
    if (busy) return fail("BUSY");
    busy = true;
    const cancel = new AbortController();
    res.once("close",() => cancel.abort());
    try {
      const result = await worker(data,cancel.signal);
      reply(res,200,result);
    } catch (error) {
      fail(error instanceof SliceError && Object.hasOwn(status,error.code) ? error.code : "SLICE_FAILED");
    } finally { busy = false; }
  });
  server.maxConnections = 8;
  return server;
}

if (import.meta.main) {
  if (!process.stdout.isTTY) {
    console.error("Chạy bộ cắt lớp ở terminal riêng để bảo vệ mã ghép nối.");
    process.exitCode = 1;
  } else {
    try {
      await installation();
      const pairingCode = randomBytes(16).toString("hex");
      const server = createSlicer({pairingCode});
      server.on("error", () => {
        console.error("Không mở được cổng cắt lớp " + port + ".");
        process.exitCode = 1;
      });
      server.listen(port,host,() => {
        console.log("Cắt lớp cục bộ tại http://" + host + ":" + port + route + ". Không gửi lệnh in.");
        console.log("Mã ghép nối phiên này (giữ kín): " + pairingCode);
        console.log("Nhấn Ctrl+C để tắt và hủy mã.");
      });
      process.once("SIGINT",() => { server.close(); server.closeAllConnections(); });
    } catch (err) {
      console.error(err instanceof SliceError ? err.message : "Không khởi động được bộ cắt lớp.");
      process.exitCode = 1;
    }
  }
}
