# Nhật ký dự án · Prompt to Print

## 13/12/2026 · Phiên 01 · Phase 0

- Hoàn thành PRD v0.1 và chia năm phase theo điều kiện nghiệm thu.
- Rà ba hướng song song: NSH và Agent CAD, slicing/máy in, kiểm thử.
- Chọn mẫu clicker cơ khí nhỏ làm fixture. Tách project chỉnh sửa, 3MF hình học và gói in theo máy.
- Đối chiếu tài liệu NSH, Bambu Studio CLI và profile A2L 0,4 mm. Chưa chạy app, slice fixture hoặc in thật.

## 13/12/2026 · Phiên 02 · Phase 0

- Đổi phạm vi kho mã sang Public; rà tài liệu trước khi công bố.
- Mốc kế: spike NSH native và viewport trên Windows; xác nhận bản CLI slice được fixture bằng profile đã resolve. Chưa công bố hỗ trợ in trực tiếp.

### Kết quả phiên 02

- Đã tạo kho mã Public và commit README, PRD, nhật ký lên `main`. Tài liệu công khai không chứa thông tin đăng nhập hay dữ liệu cá nhân của người dùng.
- Thêm [checklist Windows/NSH](WINDOWS-SMOKE.md) và [bộ sinh fixture 3MF](../tools/phase0/README.md). Astra rà tài liệu Windows và một agent tạo fixture/kiểm thử độc lập.
- Chạy `python3 -B cube.py && python3 -B -m unittest -v` trong môi trường Linux/Python 3.12: **2/2 test đạt**. Khối 20 × 20 × 20 mm, 8 đỉnh, 12 tam giác; SHA-256 fixture: `f6c53c534267eb75229a5f52ecd003a840f03611cfae85328853b8b552298b05`.
- **Chưa kiểm:** chạy NSH native, GPU viewport và slice bằng Bambu Studio trên Windows; chưa kết nối máy in. Chưa qua Phase 0.
- **Bước kế:** Chạy checklist trên Windows với NSH và Bambu Studio đã cài. Ghi phiên bản, kết quả mở fixture, layer preview và lỗi nếu có trước khi chuyển sang Agent/CAD.
