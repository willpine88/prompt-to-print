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

## 13/12/2026 · Phiên 03 · Prototype Phase 1

- Ba agent Astra 6.3 Ultra code song song: bộ dựng clicker, vỏ UI NSH, và CLI đầu-cuối. Không chờ máy Windows để viết hoặc kiểm thử logic.
- Giao diện NSH: lệnh tiếng Việt theo mẫu, chỉnh kích thước, chữ COCA, undo/redo/reset, lưu/mở một bản nháp và sơ đồ 2D. Nút xuất tạo 3MF hình học trong thư mục riêng của ứng dụng.
- Bộ dựng có thân kín với lỗ vuông xuyên, nắp tách riêng và chữ nổi 0,6 mm. Core TypeScript dùng chung cho UI và CLI; phần Rust/GPU và adapter LLM chưa có. Không nhúng profile slicer hay lệnh in.
- Từ checkout GitHub trên Linux/Node 24.24.0: **7/7 test đạt**. Xuất thử COCA, kiểm cấu trúc ZIP/XML, kích thước, các cạnh ghép kín và bảo vệ không ghi đè trên CLI.
- NSH 0.9.0 trên Linux: `nsh check`, `nsh build`, `nsh test` thành công, **2/2 test headless đạt**. Thử nút xuất trong HOME cô lập: 3MF hợp lệ ở mức gói ZIP, byte trùng với bộ dựng hình.
- **Chưa kiểm:** cửa sổ desktop Windows, đóng gói, GPU 3D, độ vừa switch, Bambu Studio slice và in trực tiếp. Đây là prototype, chưa qua toàn bộ cổng Phase 0 hoặc Phase 1.
- Mốc kế: kết nối provider LLM với schema typed và kiểm chứng mở/slice 3MF qua Bambu CLI. Không khởi động job in tự động.

### Đóng gói thử sau phiên 03

- `nsh package --target windows` chạy thành công trên Linux với runner NSH 0.9.0 x64 đã đối chiếu checksum. Đã kiểm tra ZIP và thấy EXE PE32+ x64, thư mục `nsh/` và giấy phép NSH trong gói.
- SHA-256 ZIP: `d71e26a4093667141c12d02d54c39c3db8b5854a0a23fc08a513afc6315a8d5d`. Bản portable, chưa ký số, **chưa chạy thử trên Windows**. Không có kết nối máy in.

## 13/12/2026 · Phiên 04 · Phát hành preview

- Đã tạo [GitHub pre-release v0.1.0-preview.1](https://github.com/willpine88/prompt-to-print/releases/tag/v0.1.0-preview.1) ở commit `2460114` (chỉ thêm nhật ký so với commit code `1371fab`) và tải ZIP portable Windows x64 lên mục Assets.
- GitHub báo 25,6 MiB; SHA-256 do GitHub hiển thị trùng `d71e26a4093667141c12d02d54c39c3db8b5854a0a23fc08a513afc6315a8d5d` của file gốc. Đây không phải bản mới nhất ổn định. Chưa chạy trên Windows và chưa ký số.

## 13/12/2026 · Phiên 05 · Xem mẫu 3D và Agent

- Chủ dự án xác nhận mở được EXE từ preview 1 trên máy Windows. Đây là kiểm tra khởi chạy, chưa xác nhận render 3D, xuất tệp, cắt lớp hay in trên máy thật.
- Giao ba nhánh độc lập cho GPT-6.3 Astra Ultra: xem model 3D từ mesh xuất, kết nối Agent trong NSH, và cầu nối LLM cục bộ. Không dùng máy Windows của chủ dự án để build.
- Khung xem 3D dùng Canvas và chung mesh xuất 3MF. Kéo để xoay, có nút thu phóng, xem riêng thân/nắp và chế độ sơ đồ 2D. Không dùng GPU riêng.
- Agent Bridge chỉ nghe trên loopback, ghép nối bằng mã phiên. Khi chọn gọi AI, Bridge gửi câu lệnh và sáu trường tham số đến OpenAI; API key ở tiến trình Bridge. App kiểm tra đầu ra và chỉ áp dụng sau khi người dùng duyệt. Chế độ mặc định vẫn offline.
- Linux/Node 24: **19/19 test đạt** cho hình học, 3MF, khung xem và Bridge. NSH 0.9.0: check/build đạt, **8/8 test UI headless đạt**. Ca bổ sung dùng app qua HTTP loopback thật với Provider thử nghiệm; xác nhận sửa chữ, giữ lỗ 14 mm, hỏi lại khi chưa rõ và hoàn tác.
- Đóng gói bản portable Windows x64 v0.1.1. Chưa gọi OpenAI với key thật, chưa chạy bản Windows mới trên máy thật, chưa cắt lớp hay in. Bước kế: smoke test bản mới và thử CLI slice với profile A2L đã resolve.

## 14/12/2026 · Phiên 06 · Cập nhật bản Windows

- GPT-6.3 Astra Max triển khai trình kiểm tra bản mới, giao diện và công cụ đóng gói `v0.1.2-preview.1` (build 3). App chỉ đọc danh sách GitHub Releases của dự án, bỏ bản nháp, chọn đúng kênh và ZIP Windows x64 mới hơn. Không gửi bản nháp, câu lệnh hay thông tin đăng nhập.
- Kiểm tra lúc mở và mỗi 6 giờ nếu app vẫn chạy, có nút tắt. Chỉ tải sau khi xác nhận thư mục cài dành riêng cho app. NSH kiểm chữ ký và SHA-256, xếp lịch cài lúc đóng bình thường, không tự khởi động lại. Bản thiếu khóa xác minh chỉ báo tải thủ công. Giữ cùng ID và ô nháp; không tự ghi đè.
- Linux/Node 24: **24/24 test đạt**. NSH 0.9.0: check/build đạt, **12/12 test headless** kể cả xác nhận/hủy cài, lỗi chữ ký, lỗi mạng. Ca riêng dùng đúng UI preview 0.1.0 và chuyển dữ liệu nháp qua hai engine headless: mở lại được COCA, thân 34 mm, lỗ 14 mm.
- Tạo được ZIP Windows x64 thủ công và bộ ZIP + manifest ký bằng khóa thử. Đối chiếu digest và xác minh Ed25519 độc lập; manifest thay một byte bị từ chối. Đã xóa khóa thử. Truy vấn GitHub trực tiếp xác nhận chỉ có release cũ; transport NSH headless trên cloud không kết nối được GitHub, nên kiểm thử luồng cập nhật dùng phản hồi giả lập.
- **Chưa phát hành bản mới hoặc cấu hình khóa ký phát hành.** Chưa chạy cài-on-close trên Windows thật. Bước tiếp theo: bootstrap một ZIP có khóa xác minh đã chốt, phát hành qua GitHub và chạy [checklist trên Windows](WINDOWS-SMOKE.md). Preview cũ cần tải bản có updater thủ công lần đầu.

## 15/12/2026 · Phiên 07 · Dự án chỉnh sửa, cắt lớp và chuẩn bị phát hành

- Sáu lượt GPT‑6.3 Astra Max chia phần dự án, lõi cắt lớp, giao diện, bàn giao, đóng gói và kiểm thử độc lập. Phiên bản mã nguồn `v0.1.3-preview.1`, build 4.
- Thêm dự án `.ptp.json` có kiểm tra schema, mở qua hộp chọn tệp, hoàn tác được và không ghi đè ô nháp. Chữ trong ngoặc không thể âm thầm sửa kích thước; kiểm tra cả lệnh offline và đề xuất Agent.
- Dùng Bambu Studio CLI 02.09.02.65 chính hãng trên Linux với cấu hình gốc đã resolve cho A2L 0,4 mm, Standard 0,20 mm và PLA Basic. Kiểm thử thật: khối 20 mm ra 100 lớp, khoảng 19 phút 41 giây / 3,63 g; clicker mặc định 50 lớp, 18 phút 40–43 giây / 5,49–5,50 g. COCA rộng 34 mm ra 50 lớp, xấp xỉ 19 phút 45 giây / 6,17 g. Đây là ước tính của slicer, không phải khối lượng phần in. Ca rộng 200 mm có bố trí ngang 401 mm bị chặn trước khi cắt. Đã thử hủy tiến trình thật.
- Ứng dụng nhận các lớp lấy mẫu từ đường đùn thật và bỏ kết quả khi sửa mẫu. Gói đã cắt chỉ để **kiểm tra thủ công** trong Bambu Studio. App xác minh SHA-256 trước khi chép đường dẫn. Không mở Connect/không gửi máy vì CLI ghi cảnh báo T65535 và thiếu mã máy trong metadata; chưa chứng minh đầu ra phù hợp với A2L thực.
- Linux/Node: 42 ca hồi quy/giả lập và ca tích hợp slicer thật đạt. NSH headless: 29 ca qua giao diện; thêm luồng app → HTTP cục bộ → Bambu CLI thật → xem mẫu lớp trên Linux. Kiểm chứng độc lập 3MF đầu vào bằng lib3mf. Không tính headless là kiểm tra Windows thật.
- [Điều kiện nghiệm thu](ACCEPTANCE.md) và [quy trình đóng gói Windows](WINDOWS-RELEASE.md). Còn cần xác nhận Windows, khóa ký phát hành lâu dài, đối chiếu đầy đủ bằng Bambu Studio và thử lắp/in thật. Không mở quyền máy in hoặc trả phí API trong phiên này.
