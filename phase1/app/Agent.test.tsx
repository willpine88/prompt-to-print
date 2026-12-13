import { expect, open, test, type App, type StubRequest, type StubResponse } from "nsh/test";
import { DEFAULT_SPEC } from "./src/model";

const code = "abcdef01".repeat(4);
const command = "đổi chữ thành COCA";
const route = "POST http://127.0.0.1:43127/v1/propose";
const suggestion = { kind: "proposal", spec: { ...DEFAULT_SPEC, label: "COCA" } };
const appWith = (reply: StubResponse | ((r: StubRequest) => StubResponse)) =>
  open("./App.tsx", { width: 1060, height: 760, platform: "windows", network: { [route]: reply } });

async function ask(app: App) {
  await app.press("Dùng Agent Bridge");
  await app.type("pairing", code);
  await app.type("command", command);
  await app.press("Gửi yêu cầu");
}

test("the local default and an invalid session never contact the bridge", async () => {
  let calls = 0;
  const app = await appWith(() => { calls++; return { body: suggestion }; });
  await app.type("command", "rộng 34");
  await app.press("Áp dụng");
  await app.press("Dùng Agent Bridge");
  await app.type("pairing", "not-a-session");
  await app.type("command", command);
  await app.press("Gửi yêu cầu");
  await app.waitFor("Dán mã phiên 32 ký tự từ Agent Bridge, không dùng API key.");
  expect(calls).toBe(0);
  expect(app.texts()).toContain("01   Thân    34 × 30 × 10 mm");
  expect(app.texts()).toContain("Chữ nổi 0.6 mm: DEMO");
});

test("review a proposal before applying, undo, discard session without storing it", async () => {
  const requests: StubRequest[] = [];
  const app = await appWith(request => { requests.push(request); return { body: suggestion }; });
  await ask(app);
  await app.waitFor("Áp dụng đề xuất");
  expect(requests.length).toBe(1);
  const req = requests[0]!;
  expect(req.headers.authorization ?? req.headers.Authorization).toBe("Bearer " + code);
  expect(JSON.parse(req.body!)).toEqual({ prompt: command, current: DEFAULT_SPEC });
  expect(app.texts()).toContain("Chữ: DEMO → COCA");
  expect(app.texts()).toContain("Chữ nổi 0.6 mm: DEMO");
  await app.press("Áp dụng đề xuất");
  expect(app.texts()).toContain("Chữ nổi 0.6 mm: COCA");
  expect(app.texts().join(" ")).toContain("Lỗ vuông 14 mm");
  await app.press("Lưu nháp");
  await app.waitFor("Đã lưu bản nháp trên máy.");
  expect(JSON.stringify(app.storage())).not.toContain(code);
  await app.press("Hoàn tác");
  expect(app.texts()).toContain("Chữ nổi 0.6 mm: DEMO");
  await app.press("Về chế độ cục bộ");
  await app.press("Dùng Agent Bridge");
  expect(app.value("pairing")).toBe("");
});

test("prompt edits, rejection and reset invalidate pending proposals", async () => {
  const app = await appWith({ body: suggestion });
  await ask(app);
  await app.waitFor("Áp dụng đề xuất");
  await app.press("Bỏ qua");
  expect(app.shows("Áp dụng đề xuất")).toBe(false);
  await app.press("Gửi yêu cầu");
  await app.waitFor("Áp dụng đề xuất");
  await app.type("command", "!");
  expect(app.shows("Áp dụng đề xuất")).toBe(false);
  await app.press("Gửi yêu cầu");
  await app.waitFor("Áp dụng đề xuất");
  await app.press("Mặc định");
  expect(app.shows("Áp dụng đề xuất")).toBe(false);
  expect(app.texts()).toContain("Chữ nổi 0.6 mm: DEMO");
});

test("clarification, invalid data and HTTP errors never fall back to a local edit", async () => {
  const cases: [StubResponse, string][] = [
    [{ body: { kind: "clarify", question: "Rộng bao nhiêu mm?" } }, "Cần làm rõ: Rộng bao nhiêu mm?"],
    [{ body: { kind: "proposal", spec: { ...suggestion.spec, switchCutout: 90 } } }, "Phản hồi không hợp lệ."],
    [{ body: { kind: "proposal", spec: { ...suggestion.spec, print: true } } }, "Phản hồi không hợp lệ."],
    [{ body: { kind: "clarify", question: "x".repeat(4096) } }, "Phản hồi không hợp lệ."],
    [{ status: 401, body: suggestion }, "Mã phiên không đúng."],
    [{ status: 503, body: suggestion }, "Agent Bridge báo lỗi."],
    [{ status: 201, body: suggestion }, "Agent Bridge báo lỗi."],
    [{ error: "unreachable" }, "Không kết nối được Agent Bridge."],
  ];
  const app = await appWith(() => cases.shift()![0]);
  const notices = cases.map(([, text]) => text);
  for (const [index, text] of notices.entries()) {
    if (!index) await ask(app);
    else await app.press("Gửi yêu cầu");
    await app.waitUntil(() => app.texts().join(" ").includes(text));
    expect(app.shows("Áp dụng đề xuất")).toBe(false);
    expect(app.texts()).toContain("Chữ nổi 0.6 mm: DEMO");
    expect(app.value("command")).toBe(command);
  }
});

test("cancel waiting without applying anything", async () => {
  const app = await appWith({ open: true, body: suggestion });
  await ask(app);
  await app.press("Dừng chờ");
  await app.waitFor("Gửi yêu cầu");
  expect(app.shows("Áp dụng đề xuất")).toBe(false);
  expect(app.texts()).toContain("Chữ nổi 0.6 mm: DEMO");
});
