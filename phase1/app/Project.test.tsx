import { expect, open, test } from "nsh/test";
import { DEFAULT_SPEC, to3mf } from "./src/model";
import { parseProject, projectText } from "./src/project";

const options = {width: 1060, height: 760, platform: "windows"} as const;
const draft = JSON.stringify({...DEFAULT_SPEC, label: "COCA"});
const saved = {...DEFAULT_SPEC, width: 34, switchCutout: 14.2, label: "2026"};
const file = (text: string, name = "test.ptp.json") =>
  [{ name, data: new TextEncoder().encode(text) }];

test("changing a quoted name is atomic in Studio, including a rejected mixed request", async () => {
  const app = await open("./App.tsx", options);
  await app.type("command", 'đổi chữ thành "2026"');
  await app.press("Áp dụng");
  expect(app.texts()).toContain("Chữ nổi 0.6 mm: 2026");
  expect(app.texts().join(" ")).toContain("Lỗ vuông 14 mm    ·    Độ dày 2 mm");
  for (const text of ['rộng 35, chữ "MINH AN"', 'rộng 35, chữ “20x20x8”']) {
    await app.clear("command");
    await app.type("command", text);
    await app.press("Áp dụng");
    expect(app.texts().join(" ")).toContain("nhập trọn một tên");
    expect(app.texts()).toContain("01   Thân    30 × 30 × 10 mm");
    expect(app.texts()).toContain("Chữ nổi 0.6 mm: 2026");
    expect(app.value("command")).toBe(text);
  }
  await app.press("Hoàn tác");
  expect(app.texts()).toContain("Chữ nổi 0.6 mm: DEMO");
});

test("editable backup: export, reopen via file picker, undo, redo, recover old draft", async () => {
  const writes: [string, string][] = [];
  const app = await open("./App.tsx", {
    ...options, storage: {"clicker.v1": draft},
    modules: {"fs/promises": {
      mkdir: () => {},
      writeFile: (path: string, data: string) => { writes.push([path, data]); },
    }},
  });
  await app.type("command", 'rộng 34, lỗ switch 14,2 mm, đổi chữ thành "2026"');
  await app.press("Áp dụng");
  await app.type("command", "never include this prompt");
  for (let i = 0; i < 2; i++) {
    await app.press("Xuất dự án");
    await app.waitUntil(() => writes.length === i + 1 && app.texts().join(" ").includes(writes[i]![0].split("/").at(-1)!));
  }
  const [path, text] = writes[0]!;
  expect(path).toContain("PromptToPrint/clicker-");
  expect(path.endsWith(".ptp.json")).toBe(true);
  expect(writes[1]![0]).not.toBe(path);
  expect(writes[1]![1]).toBe(text);
  expect(JSON.parse(text)).toEqual({format:"prompt-to-print.clicker", version:1, unit:"mm", spec:saved});
  expect(app.storage()["clicker.v1"]).toBe(draft);
  await app.press("Mặc định");
  app.onPick(() => file(text));
  await app.press("Mở dự án");
  await app.waitFor("Đã mở dự án. Bản nháp trên máy vẫn giữ nguyên.");
  expect(app.picks()[0]!).toMatchObject({kind:"files", multiple:false, maxSize:4096});
  expect(app.texts()).toContain("01   Thân    34 × 30 × 10 mm");
  expect(app.texts().join(" ")).toContain("Lỗ vuông 14.2 mm");
  expect(app.texts()).toContain("Chữ nổi 0.6 mm: 2026");
  await app.press("Hoàn tác");
  expect(app.texts()).toContain("Chữ nổi 0.6 mm: DEMO");
  await app.press("Làm lại");
  expect(app.texts()).toContain("Chữ nổi 0.6 mm: 2026");
  await app.press("Mở bản lưu");
  await app.waitFor("Chữ nổi 0.6 mm: COCA");
  expect(app.storage()["clicker.v1"]).toBe(draft);
});

test("project v1 preserves deterministic 3MF geometry and rejects ambiguous data", () => {
  for (const spec of [DEFAULT_SPEC, saved, {...saved, label:""}]) {
    const restored = parseProject(projectText(spec));
    expect(restored).toEqual(spec);
    const bytes = to3mf(spec), reopened = to3mf(restored);
    expect(bytes.length).toBe(reopened.length);
    expect(bytes.every((b, i) => b === reopened[i])).toBe(true);
  }
  const good = projectText(saved);
  for (const bad of ["null", "[]", draft, good + "{}", " ".repeat(4096) + good,
    good.replace('"version": 1', '"version": 2'),
    good.replace('"version": 1', '"version": "1"'),
    good.replace('"version": 1', '"version": 1, "version": 1'),
    good.replace('"label":', '"label": "BAD", "label":'),
    good.replace('"mm"', '"cm"'), good.replace("prompt-to-print.clicker", "other"),
    good.replace('"width": 34', '"width": "34"'),
    good.replace('"height": 10', '"height": 1e999'),
    good.replace('"width": 34', '"width": 10'),
    good.replace('"label": "2026"', '"label": "MINH AN"'),
    good.replace('"label":', '"__proto__":'),
    good.replace('"label":', '"path": "/tmp/job", "label":'),
    good.replace('"spec":', '"print": true, "spec":'),
  ]) expect(() => parseProject(bad)).toThrow();
});

test("cancelled, invalid and oversized picks do not mutate Studio, draft or history", async () => {
  const app = await open("./App.tsx", {...options, storage: {"clicker.v1": draft}});
  await app.press("Thân 32 × 30 × 10 mm");
  await app.type("command", "rộng 38");
  const good = projectText(saved);
  const cases = [
    [null, "Đã hủy mở dự án."],
    [file(good, "a.3mf"), "Chọn một tệp .ptp.json."],
    [file("x".repeat(4097)), "không được vượt quá 4 KiB"],
    [file(good.replace('"version": 1', '"version": 2')), "phiên bản 1"],
    [file(good.replace('"width": 34', '"width": 10')), "không đủ khoảng hở"],
    [file("oops"), "Dự án không hợp lệ."],
  ] as const;
  for (const [answer, notice] of cases) {
    app.onPick(() => answer);
    await app.press("Mở dự án");
    await app.waitUntil(() => app.texts().join(" ").includes(notice));
    expect(app.storage()["clicker.v1"]).toBe(draft);
    expect(app.value("command")).toBe("rộng 38");
    expect(app.texts()).toContain("01   Thân    32 × 30 × 10 mm");
    expect(app.texts()).toContain("Chữ nổi 0.6 mm: DEMO");
  }
  await app.press("Hoàn tác");
  expect(app.texts()).toContain("01   Thân    30 × 30 × 10 mm");
});

test("invalid old draft and failed backup keep the current model and old slot intact", async () => {
  const tampered = JSON.stringify({...DEFAULT_SPEC, label:"OLD", unrelated:"private"});
  const app = await open("./App.tsx", {
    ...options, storage: {"clicker.v1": tampered},
    modules: {"fs/promises": {mkdir: () => {}, writeFile: () => { throw new Error("write failed"); }}},
  });
  await app.press("Đổi chữ thành COCA");
  await app.press("Mở bản lưu");
  await app.waitUntil(() => app.texts().join(" ").includes("Dự án không hợp lệ."));
  await app.press("Xuất dự án");
  await app.waitUntil(() => app.texts().join(" ").includes("write failed"));
  expect(app.storage()["clicker.v1"]).toBe(tampered);
  expect(app.texts()).toContain("Chữ nổi 0.6 mm: COCA");
  expect(app.texts().join(" ")).not.toContain("private");
  await app.press("Hoàn tác");
  expect(app.texts()).toContain("Chữ nổi 0.6 mm: DEMO");
});
