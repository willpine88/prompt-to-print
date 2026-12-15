import { expect, open, test, type App, type StubRequest, type StubResponse } from "nsh/test";
import { layerBounds, drawLayer } from "./src/SlicePreview";
import type { Sample } from "./src/SliceClient";
import { DEFAULT_SPEC } from "./src/model";

const route = "POST http://127.0.0.1:43128/v1/slice";
const code = "d3".repeat(16);
const filename = "ptp-" + "ab".repeat(16) + ".gcode.3mf";
const result = {
  kind: "sliced", verified: true, sha256: "cd".repeat(32), filename,
  path: "C:\\Users\\Demo\\PromptToPrint\\slices\\" + filename,
  profile: "Bambu Lab A2L 0.4 nozzle", material: "Bambu PLA Basic @BBL A2L 0.4 nozzle",
  process: "0.20mm Standard @BBL A2L", plate: 1, grams: 3.56, seconds: 515, layers: 50,
  preview: [
    { z: 0.2, lines: [[134, 145, 164, 145], [164, 145, 164, 175]] },
    { z: 10, lines: [[155, 145, 155, 175]] },
  ],
};
const studio = (reply: StubResponse | ((request: StubRequest) => StubResponse)) =>
  open("./App.tsx", {
    width: 850, height: 600, platform: "windows",
    storage: { "updates.auto.v1": "off" }, network: { [route]: reply },
  });
async function start(app: App) {
  await app.press("Chuẩn bị in");
  await app.type("slice-pairing", code);
  await app.press("Cắt lớp");
}

test("slicing is explicit, local and separate from the Agent session", async () => {
  const app = await studio({ body: result });
  await app.press("Chuẩn bị in");
  await app.waitUntil(() => app.layout("slice-pairing")?.clipped === false);
  await app.type("slice-pairing", "invalid");
  await app.press("Cắt lớp");
  await app.waitFor("Dán mã phiên 32 ký tự từ dịch vụ cắt lớp, không dùng mã Agent.");
  expect(app.requests()).toHaveLength(0);
  await app.press("Xóa mã");
  await app.type("slice-pairing", code);
  await app.press("Cắt lớp");
  await app.waitFor("slice-estimates");
  expect(app.requests()).toHaveLength(1);
  const req = app.requests()[0]!;
  expect(req.headers.authorization ?? req.headers.Authorization).toBe("Bearer " + code);
  expect(JSON.parse(req.body!)).toEqual({ spec: DEFAULT_SPEC, profile: "a2l-04-pla-020" });
  expect(app.texts().join(" ")).toContain("50 lớp   ·   Ước tính từ Bambu Studio: thời gian 8 phút 35 giây   ·   Nhựa 3,56 g");
  expect(app.shows("slice-layer")).toBe(true);
  expect(app.enabled("Mẫu trước")).toBe(false);
  await app.press("Mẫu sau");
  expect(app.texts().join(" ")).toContain("Z 10,00 mm");
  expect(app.enabled("Mẫu sau")).toBe(false);
  await app.press("Mẫu trước");
  expect(app.texts().join(" ")).toContain("Z 0,20 mm");
  await app.press("Xóa mã");
  expect(app.shows("slice-estimates")).toBe(false);
  expect(app.shows("slice-layer")).toBe(false);
  expect(app.value("slice-pairing")).toBe("");
  expect(JSON.stringify(app.storage())).not.toContain(code);
  expect(app.openedUrls()).toHaveLength(0);
});

test("camera changes keep a slice, model edits discard it and undo cannot restore it", async () => {
  const app = await studio({ body: result });
  await start(app);
  await app.waitFor("slice-estimates");
  await app.press("Xoay phải");
  expect(app.shows("slice-estimates")).toBe(true);
  await app.press("Đổi chữ thành COCA");
  await app.waitFor("Mẫu hoặc cấu hình đã thay đổi. Cần cắt lớp lại.");
  await app.press("Hoàn tác");
  expect(app.shows("slice-estimates")).toBe(false);
  expect(app.shows("slice-layer")).toBe(false);
  expect(app.shows("Kiểm tra gói cắt lớp")).toBe(false);
  expect(app.requests()).toHaveLength(1);
  expect(app.openedUrls()).toHaveLength(0);
});

test("abort pending requests on cancellation and on edit; a new request still works", async () => {
  let count = 0;
  const app = await studio(() => ({ body: result, open: ++count < 3 }));
  await start(app);
  await app.press("Hủy cắt lớp");
  await app.waitFor("Đã dừng chờ cắt lớp.");
  await app.press("Cắt lớp");
  await app.waitFor("Hủy cắt lớp");
  await app.press("Đổi chữ thành COCA");
  await app.waitFor("Mẫu hoặc cấu hình đã thay đổi. Cần cắt lớp lại.");
  expect(app.shows("slice-estimates")).toBe(false);
  await app.press("Cắt lớp");
  await app.waitFor("slice-estimates");
  expect(JSON.parse(app.requests()[2]!.body!).spec.label).toBe("COCA");
  expect(app.openedUrls()).toHaveLength(0);
});

test("never invent usage, time or extrusion data when a worker has none", async () => {
  const app = await studio({ body: { ...result, preview: [], grams: null, seconds: null } });
  await start(app);
  await app.waitFor("slice-estimates");
  expect(app.texts().join(" ")).toContain("thời gian chưa rõ   ·   Nhựa chưa rõ");
  expect(app.texts().join(" ")).toContain("Không có dữ liệu xem lớp.");
  expect(app.shows("slice-layer")).toBe(false);
});

test("a bad profile, unsafe toolpath or network error never replaces the current model or presents a job", async () => {
  const invalid = "Không xác minh được kết quả cắt lớp.";
  const cases: [StubResponse, string][] = [
    [{ status: 401, body: {} }, "Mã phiên cắt lớp không đúng."],
    [{ status: 422, body: { code: "PROFILE", error: "raw-message" } }, "Sai cấu hình máy"],
    [{ status: 422, body: { code: "OVERBED", error: "raw-message" } }, "Mẫu vượt vùng in"],
    [{ error: "unreachable" }, "Không kết nối được dịch vụ cắt lớp"],
    [{ body: { ...result, material: "Bambu ABS" } }, invalid],
    [{ body: { ...result, profile: "Bambu Lab A2L 0.6 nozzle" } }, invalid],
    [{ body: { ...result, verified: false } }, invalid],
    [{ body: { ...result, sha256: "fake" } }, invalid],
    [{ body: { ...result, path: "C:\\Other\\" + filename } }, invalid],
    [{ body: { ...result, grams: -1 } }, invalid],
    [{ body: { ...result, preview: [{ z: 0.2, lines: [[5, 5, 350, 400]] }] } }, invalid],
    [{ body: { ...result, preview: [{ z: 0.2, lines: Array(501).fill([1, 1, 1, 2]) }] } }, invalid],
    [{ body: { ...result, print: true } }, invalid],
  ];
  const app = await studio(() => cases.shift()![0]);
  const notices = cases.map(([, text]) => text);
  await app.type("slice-pairing", code);
  for (const notice of notices) {
    await app.press("Cắt lớp");
    await app.waitUntil(() => app.texts().join(" ").includes(notice));
    expect(app.texts().join(" ")).not.toContain("raw-message");
    expect(app.texts()).toContain("Chữ nổi 0.6 mm: DEMO");
    expect(app.shows("slice-estimates")).toBe(false);
    expect(app.shows("Kiểm tra gói cắt lớp")).toBe(false);
  }
  expect(app.requests()).toHaveLength(notices.length);
  expect(app.openedUrls()).toHaveLength(0);
});

test("sampled paths share one frame, keep Y up and never bridge separate extrusions", () => {
  const segments: Sample[] = [
    { z: 0.2, lines: [[100, 100, 110, 110], [115, 100, 120, 110]] },
    { z: 0.4, lines: [[100, 100, 105, 100]] },
  ];
  const frame = layerBounds(segments);
  const path: [string, number, number][] = [];
  const ctx = {
    fillRect() {}, beginPath() {}, stroke() {},
    moveTo(x: number, y: number) { path.push(["start", x, y]); },
    lineTo(x: number, y: number) { path.push(["end", x, y]); },
  } as unknown as Parameters<typeof drawLayer>[0];
  for (const layer of segments) drawLayer(ctx, { width: 228, height: 128 }, frame, layer);
  expect(path).toEqual([
    ["start", 14, 114], ["end", 114, 14], ["start", 164, 114], ["end", 214, 14],
    ["start", 14, 114], ["end", 64, 114],
  ]);
});

test("a stalled response expires without retrying or showing a previous job", async () => {
  const app = await open("./App.tsx", {
    width: 1060, height: 760, platform: "windows", clock: {},
    storage: { "updates.auto.v1": "off" }, network: { [route]: { body: result, open: true } },
  });
  await start(app);
  await app.waitFor("Hủy cắt lớp");
  await app.clock!.fastForward(100_001);
  await app.waitUntil(() => app.texts().join(" ").includes("Quá thời gian chờ cắt lớp."));
  expect(app.shows("slice-estimates")).toBe(false);
  expect(app.shows("Kiểm tra gói cắt lớp")).toBe(false);
  expect(app.requests()).toHaveLength(1);
  expect(app.openedUrls()).toHaveLength(0);
});
