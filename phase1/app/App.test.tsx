import { expect, open, test } from "nsh/test";

const studio = () => open("./App.tsx", { width: 1060, height: 760 });

test("edit dimensions, label, undo, redo, reset", async () => {
  const app = await studio();
  await app.type("command", "rộng 34");
  await app.press("Áp dụng");
  await app.press("Đổi chữ thành COCA");
  expect(app.texts()).toContain("01   Thân    34 × 30 × 10 mm");
  expect(app.texts()).toContain("Chữ nổi 0.6 mm: COCA");
  await app.press("Hoàn tác");
  expect(app.texts()).toContain("Chữ nổi 0.6 mm: DEMO");
  await app.press("Làm lại");
  expect(app.texts()).toContain("Chữ nổi 0.6 mm: COCA");
  await app.press("Mặc định");
  expect(app.texts()).toContain("01   Thân    30 × 30 × 10 mm");
});

test("load saved draft and retain it after an invalid command", async () => {
  const app = await studio();
  await app.press("Đổi chữ thành COCA");
  await app.press("Lưu nháp");
  await app.waitFor("Đã lưu bản nháp trên máy.");
  await app.press("Mặc định");
  await app.press("Mở bản lưu");
  await app.waitFor("Đã mở bản lưu.");
  await app.type("command", "lỗ switch 99");
  await app.submit("command");
  expect(app.texts().join(" ")).toContain("không đủ khoảng hở");
  expect(app.texts()).toContain("Chữ nổi 0.6 mm: COCA");
  expect(app.texts().join(" ")).toContain("Lỗ vuông 14 mm");
});
