import { expect, open, test, type StubRequest } from "nsh/test";
import { BUILD, RELEASES_API, VERSION } from "./src/updates";
import { DEFAULT_SPEC } from "./src/model";

const version = "0.2.0-preview.1";
const tag = "v" + version;
const prefix = "https://github.com/willpine88/prompt-to-print/releases/";
const path = prefix + "download/" + tag + "/";
const archive = "Prompt-to-Print-" + version + "-windows-x86_64.zip";
const release = {
  draft: false, prerelease: true, tag_name: tag, html_url: prefix + "tag/" + tag,
  assets: [archive, "latest.json", "latest.json.sig"].map(name =>
    ({name, state: "uploaded", size: 700, browser_download_url: path + name})),
};
const options = { width: 850, height: 600, platform: "windows" } as const;
const route = "GET " + RELEASES_API;
const mockUpdate = { version, url: path + archive, shell: false, canInstall: true };
const shellInfo = { version: VERSION, build: BUILD, nshVersion: "0.9.0", packages: false };
const draft = JSON.stringify({ ...DEFAULT_SPEC, width: 34, label: "COCA" });

test("automatic update checks only the public repo, then stages on exit without overwriting a draft", async () => {
  const calls: string[] = [];
  const requests: StubRequest[] = [];
  const app = await open("./App.tsx", {
    ...options, storage: { "clicker.v1": draft },
    network: { [route]: r => { requests.push(r); return {body: [release]}; } },
    modules: { "nsh/updater": {
      shellInfo, checkForUpdate: ({ url }) => { calls.push(url); return mockUpdate; },
      downloadUpdate: () => { calls.push("download"); },
      installOnQuit: () => { calls.push("on-quit"); },
    } },
  });
  await app.waitFor("Cài khi đóng");
  await app.press("Cài khi đóng");
  expect(app.texts().join(" ")).toContain("thay cả thư mục");
  await app.press("Để sau");
  expect(calls).toEqual([]);
  await app.press("Cài khi đóng");
  await app.press("Cho phép cài khi đóng (phiên này)");
  await app.waitUntil(() => app.texts().join(" ").includes("sẽ cài khi thoát"));
  expect(calls).toEqual([path + "latest.json", "download", "on-quit"]);
  expect(requests.length).toBe(1);
  expect(!requests[0].body).toBe(true);
  expect(JSON.stringify(requests)).not.toContain("COCA");
  expect(app.shows("Kiểm tra")).toBe(false);
  expect(app.storage()["clicker.v1"]).toBe(draft);
  await app.press("Mở bản lưu");
  await app.waitFor("Chữ nổi 0.6 mm: COCA");
  await app.press("Mặc định");
  expect(app.storage()["clicker.v1"]).toBe(draft);
});

test("unsigned host only offers the canonical GitHub page; toggling off persists, manual check stays manual", async () => {
  let requests = 0, attempts = 0;
  const settings = {
    ...options, network: { [route]: () => { requests++; return {body: [release]}; } },
    modules: { "nsh/updater": { checkForUpdate: () => { attempts++; return mockUpdate; } } },
  };
  const app = await open("./App.tsx", settings);
  await app.waitFor("Mở GitHub");
  expect(requests).toBe(1);
  await app.press("Tự kiểm tra: Bật");
  await app.waitFor("Đã tắt tự kiểm tra.");
  expect(app.storage()["updates.auto.v1"]).toBe("off");
  const reopened = await open("./App.tsx", { ...settings, storage: app.storage() });
  await reopened.waitFor("Đã tắt tự kiểm tra.");
  expect(requests).toBe(1);
  await reopened.press("Kiểm tra");
  await reopened.waitFor("Mở GitHub");
  expect(attempts).toBe(0);
  expect(requests).toBe(2);
});

test("signature error does not offer an unverified installer or block offline work", async () => {
  let downloads = 0;
  const app = await open("./App.tsx", {
    ...options, network: { [route]: {body: [release]} },
    modules: { "nsh/updater": { shellInfo,
      checkForUpdate: () => { throw new Error("invalid signature"); },
      downloadUpdate: () => { downloads++; } } },
  });
  await app.waitFor("Cài khi đóng");
  await app.press("Cài khi đóng");
  await app.press("Cho phép cài khi đóng (phiên này)");
  await app.waitFor("Không xác minh hoặc cài được bản mới. Vẫn dùng bản hiện tại.");
  expect(downloads).toBe(0);
  expect(app.shows("Mở GitHub")).toBe(false);
  await app.press("Đổi chữ thành COCA");
  expect(app.texts()).toContain("Chữ nổi 0.6 mm: COCA");
});

test("GitHub failure leaves studio usable; retry sees current release", async () => {
  let checks = 0;
  const app = await open("./App.tsx", {
    ...options, network: { [route]: () => (++checks === 1 ? { status: 503 } : {body: []}) },
  });
  await app.waitFor("Không kiểm tra được GitHub. Vẫn dùng được ứng dụng.");
  await app.press("Đổi chữ thành COCA");
  await app.press("Kiểm tra");
  await app.waitFor("Chưa có bản Windows mới hơn.");
  expect(checks).toBe(2);
  expect(app.texts()).toContain("Chữ nổi 0.6 mm: COCA");
});
