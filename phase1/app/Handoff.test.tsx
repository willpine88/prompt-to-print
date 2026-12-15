import { expect, open, test } from "nsh/test";
import { createHash } from "crypto";

const filename = "ptp-" + "09ab".repeat(8) + ".gcode.3mf";
const home = "C:\\Users\\Test & Review";
const path = home + "\\PromptToPrint\\slices\\" + filename;
const readPath = "${homeDir}/PromptToPrint/slices/" + filename;
const endpoint = "POST http://127.0.0.1:43128/v1/slice";
const review = "Kiểm tra gói cắt lớp", confirm = "Sao chép đường dẫn";
const fixture = "PK\x03\x04plate 1";
const slice = {
  kind: "sliced", verified: true, filename, path, sha256: createHash("sha256").update(fixture).digest("hex"),
  profile: "Bambu Lab A2L 0.4 nozzle", material: "Bambu PLA Basic @BBL A2L 0.4 nozzle",
  process: "0.20mm Standard @BBL A2L", plate: 1, layers: 4, grams: 2.1, seconds: 75,
  preview: [{ z: 0.2, lines: [[50, 50, 51, 51]] }],
};

async function prepare(read: (path: string) => string | Promise<string>) {
  // NSH stubs serialize through JSON. Use an ASCII fixture for mocked reads;
  // native byte arrays and archive changes are covered in handoff.test.mjs.
  const app = await open("./App.tsx", {
    platform: "windows", width: 850, height: 600, clipboard: "prior", storage: { "updates.auto.v1": "off" },
    network: { [endpoint]: { body: slice, headers: { "content-type": "application/json" } } },
    modules: { os: { homedir: home }, "fs/promises": { readFile: read } },
  });
  expect(app.shows(review)).toBe(false);
  await app.press("Chuẩn bị in");
  await app.type("slice-pairing", "a1".repeat(16));
  await app.press("Cắt lớp");
  await app.waitFor(review);
  expect(app.shows(confirm)).toBe(false);
  return app;
}

test("copy only a confirmed local path after checking the reviewed digest twice", async () => {
  const reads: string[] = [];
  const app = await prepare(p => { reads.push(p); return fixture; });
  await app.press(review);
  await app.waitFor(confirm);
  await app.waitUntil(() => app.layout(confirm)?.clipped === false && app.layout("handoff-path")?.clipped === false);
  expect(app.texts().join(" ")).toContain(slice.profile);
  expect(app.texts().join(" ")).toContain(slice.process);
  expect(app.texts().join(" ")).toContain(slice.material);
  expect(app.texts().join(" ")).toContain(slice.sha256.slice(0, 32));
  expect(app.clipboard()).toBe("prior");
  await app.press("Hủy bàn giao");
  expect(reads).toEqual([readPath]);
  expect(app.openedUrls()).toEqual([]);
  await app.press(review);
  await app.press(confirm);
  await app.waitFor("Đóng thông tin gói");
  expect(reads).toEqual([readPath, readPath, readPath]);
  expect(app.clipboard()).toBe(path);
  expect(app.openedUrls()).toEqual([]);
  expect(app.texts().join(" ")).toContain("Chỉ xem thử, chưa gửi máy in");
  expect(app.shows(review)).toBe(false);
  await app.press("Đóng thông tin gói");
  expect(app.shows("handoff-path")).toBe(false);
  expect(app.clipboard()).toBe(path);
  expect(app.requests().length).toBe(1);
  expect(JSON.stringify(app.storage())).not.toContain(filename);
});

test("review cannot survive a model change, even after undo", async () => {
  const app = await prepare(() => fixture);
  await app.press(review);
  await app.press("Đổi chữ thành COCA");
  await app.press("Hoàn tác");
  expect(app.shows(confirm)).toBe(false);
  expect(app.shows(review)).toBe(false);
  expect(app.openedUrls()).toEqual([]);
});

test("a repeated copy requires a fresh hash, never a stale path", async () => {
  let reads = 0;
  const app = await prepare(() => ++reads < 3 ? fixture : fixture + "changed");
  await app.press(review);
  await app.press(confirm);
  await app.waitFor("Đóng thông tin gói");
  await app.press(confirm);
  await app.waitUntil(() => app.texts().join(" ").includes("Hãy cắt lớp lại"));
  expect(reads).toBe(3);
  expect(app.openedUrls()).toEqual([]);
  expect(app.shows(confirm)).toBe(false);
});

test("a changed local archive blocks handoff", async () => {
  let reads = 0;
  const app = await prepare(() => ++reads === 1 ? fixture : fixture + "changed");
  await app.press(review);
  await app.press(confirm);
  await app.waitUntil(() => app.texts().join(" ").includes("Hãy cắt lớp lại"));
  expect(app.clipboard()).toBe("prior");
  expect(app.texts().join(" ")).toContain("Hãy cắt lớp lại");
  expect(app.openedUrls()).toEqual([]);
  expect(app.shows("handoff-path")).toBe(false);
});

test("a missing archive never exposes a path", async () => {
  const app = await prepare(() => { throw new Error("missing"); });
  await app.press(review);
  await app.waitUntil(() => app.texts().join(" ").includes("Hãy cắt lớp lại"));
  expect(app.openedUrls()).toEqual([]);
  expect(app.shows(confirm)).toBe(false);
  expect(app.shows("handoff-path")).toBe(false);
});
