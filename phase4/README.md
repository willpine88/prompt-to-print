# Bàn giao để xem thử trong Bambu Studio

**Không gửi lệnh in.** Tệp cắt lớp chỉ dùng đối chiếu. Bản này không gọi Bambu Connect, không mở chương trình ngoài để in, không kết nối máy, không tự thử lại.

## Cách xem gói trên Windows

1. Sau khi **Cắt lớp** thành công, xem các lớp mẫu rồi bấm **Kiểm tra gói cắt lớp**. Đối chiếu A2L 0,4 mm, 0,20 mm Standard, Bambu PLA Basic, Textured PEI Plate, số lớp và tên gói. Đây là cấu hình cắt lớp, không phải thông tin đọc từ máy in.
2. Chọn **Sao chép đường dẫn**. App kiểm tra lại SHA-256 rồi mới thay nội dung clipboard bằng đường dẫn tệp trên máy. Không đọc clipboard. Nếu tệp thiếu hoặc thay đổi, hãy cắt lại. **Hủy bàn giao** bỏ bước duyệt trong app. **Đóng thông tin gói** sau khi chép không xóa tệp hay thay clipboard.
3. Tự mở Bambu Studio, chọn mở tệp và dán đường dẫn vào ô tên tệp. Chỉ kiểm tra hình học, hướng, vị trí, cấu hình, preview toàn bộ lớp và ước tính. Nếu gói bị từ chối hoặc sai cấu hình, dùng **Xuất 3MF** trong Prompt to Print để lấy hình học gốc. Mở tệp hình học trong Bambu Studio, chọn lại đúng máy, đầu phun, bàn, vật liệu và quy trình trước khi cắt lại. Không ép dùng profile không khớp.

Mã băm xác nhận **đúng tệp tại lúc kiểm tra**, không chứng nhận chất lượng, an toàn in hay độ vừa switch. Đổi mẫu, cấu hình, mã phiên hoặc cắt lại sẽ bỏ kết quả đang duyệt. Nếu đã chép đường dẫn, bỏ qua tệp cũ sau khi thay đổi. Chỉ dùng dịch vụ cắt lớp cục bộ đáng tin cậy.

**Quyền truy cập:** NSH 0.9 gộp quyền đọc và ghi clipboard vào `clipboard: true`. App chỉ gọi `Clipboard.writeText` theo thao tác trên để người dùng có thể dán đường dẫn dài; không đọc clipboard bằng mã bàn giao. Quyền `homeDir` dùng đối chiếu thư mục người dùng, còn quyền đọc tệp được giới hạn trong `PromptToPrint/slices`. Đường dẫn có thể chứa tên tài khoản trên máy, không nên dán vào nơi công khai.

## Vì sao chưa có nút gửi máy?

Với CLI Bambu Studio 02.09.02.65 trên Linux, phép thử ghi nhận `Invalid T command (T65535)` và trường `printer_model_id` rỗng trong `Metadata/slice_info.config`. Việc xác minh preset và mã băm không giải quyết hai tín hiệu này. Chưa chứng minh chúng vô hại trên A2L. Vì vậy app không đăng ký quyền mở giao thức Connect; bản thử giao thức chỉ nằm trong mã kiểm thử, ngoài app và gói phát hành.

- [Hướng dẫn tích hợp chính hãng](https://wiki.bambulab.com/en/software/third-party-integration#how-to-integrate-with-bambu-connect-via-url-scheme): giao thức của Bambu Connect yêu cầu **nhập tệp**; không trả biên nhận máy đã in. API tạo/giám sát tác vụ của Local Server SDK thuộc diện phải đăng ký và được Bambu Lab xét duyệt.
- [Thông báo Bambu Lab ngày 12/11/2026](https://forum.bambulab.com/t/a-postmortem-on-this-weeks-cloud-traffic-anomaly/262567/1) phân biệt theo dõi với quyền khởi động in trên cloud. Không dùng API cloud riêng hoặc giả danh phần mềm khác.
- [Nhật ký firmware A2L](https://wiki.bambulab.com/en/a2l/manual/a2l-firmware-release-history) liệt kê 01.01.06.00 ngày 17/11/2026. Chưa có xác nhận về phiên bản cài trên máy thực tế hay khả năng dùng SDK trên cấu hình này.

## Điều kiện mở tiếp

Trước tiên phải xử lý tín hiệu từ CLI, so sánh hai fixture trong Bambu Studio Windows và xác minh tệp có thể nhập đúng trên tổ hợp máy, firmware và Connect thực tế. Mọi thao tác gửi máy sau này phải có đường tích hợp được hỗ trợ, xác nhận mới gắn với thiết bị thật, mã băm và bộ cấu hình, cùng biên nhận liên kết đúng job. Phân biệt từng trạng thái: **đã lưu → đã kiểm tra → đã chép đường dẫn** (app hiện tại); **đã yêu cầu mở → đã nhập → máy đã nhận → đang in** (chưa hỗ trợ). Khi không rõ trạng thái thì dừng, không gửi lại.

Từ `phase1/app`: `node --test ../tests/handoff.test.mjs` và `nsh test --release Handoff.test.tsx`. Các bài kiểm thử không khởi chạy Connect hoặc gửi lệnh đến máy.
