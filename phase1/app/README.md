# Phase 1 · Prototype clicker

Bản đầu thử luồng **câu lệnh tiếng Việt theo mẫu → thông số clicker → 3MF hình học**. Đầu ra có thân với lỗ switch hình vuông, nắp tách riêng và chữ nổi kiểu điểm. Đây không phải mô hình đã xác nhận lắp vừa switch thật.

## Chạy CLI (đã kiểm thử trên Linux với Node.js 24)

Từ thư mục này:

```powershell
node tools/export-3mf.mjs --prompt "Tạo clicker 32x30x10 mm, lỗ switch 14 mm, thành 2 mm, chữ DEMO" --out clicker.3mf
node --test tools/export-3mf.test.mjs ../tests/model.test.mjs
```

Dùng tên file mới; CLI không ghi đè. Ví dụ lệnh chỉnh cục bộ trong app: `đổi chữ thành DEMO`, `rộng 34 sâu 30 cao 12`, `xóa chữ`.

## Thử app NSH

Cài NSH 0.9.0 theo [tài liệu chính thức](https://nsh.dev/docs/). Chạy `nsh check`, `nsh build`, `nsh test`, rồi `nsh run --target windows` trong thư mục chứa `nsh.json` trên Windows; xem [checklist phần cứng](../../docs/WINDOWS-SMOKE.md). Giao diện xem mô hình 3D với xoay và phóng, có hoàn tác/làm lại và lưu một bản nháp. Nút xuất 3MF lưu vào thư mục `PromptToPrint` trong thư mục cá nhân. Kiểm thử headless không thay thế việc chạy cửa sổ Windows, viewport GPU hoặc máy in thật.

Mặc định chạy bộ phân tích câu lệnh cục bộ. Có thể thử AI bằng [Agent Bridge](../../phase2/agent-bridge/README.md). Tệp xuất chỉ chứa hình học để chuẩn bị bước slice; không có profile, gcode hay lệnh gửi máy.
