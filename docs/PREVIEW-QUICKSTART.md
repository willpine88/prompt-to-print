# Prompt to Print · Thử trên Windows x64

1. Giải nén toàn bộ ZIP và giữ nguyên thư mục riêng của ứng dụng. Không chép EXE rời vào thư mục chứa tệp cá nhân. Mở `Prompt to Print.exe`; giữ thư mục `nsh` và các tệp đi kèm ở nguyên vị trí. Đây là bản portable thử nghiệm, không phải bộ cài ký số.
2. Bấm **Đổi chữ thành COCA**, rồi xoay và phóng to mẫu. Thân, lỗ switch và nắp xem trước lấy từ cùng hình học với tệp xuất.
3. Bấm **Xuất 3MF**. Tệp nằm trong thư mục `PromptToPrint` trong thư mục cá nhân của Windows. Đây là 3MF hình học, chưa có dữ liệu cắt lớp hay lệnh in.

## Lưu dự án và chuẩn bị in

- **Xuất dự án** lưu tệp chỉnh sửa `.ptp.json` riêng, không ghi đè ô nháp. **Mở dự án** để nạp lại từ tệp.
- **Chuẩn bị in** dùng [bộ cắt lớp cục bộ](../phase3/slicer/README.md) nếu đã cài đúng Bambu Studio. Chỉ dùng mẫu thử, không dùng bản cắt để khởi động máy. [Luồng kiểm tra trước khi in](../phase4/README.md).

## Nâng phiên bản

Nếu đã lưu nháp ở bản cũ, bấm **Mở bản lưu** trước khi lưu mới. Các bản dùng chung một ô nháp dù giải nén ở hai nơi. Xem [cách kiểm tra và cài bản cập nhật có chữ ký](UPDATES.md).

## Agent Bridge tùy chọn

Không cần Agent Bridge, Node.js hay API key để xem mẫu, dùng lệnh theo khuôn, hoặc xuất 3MF. Chỉ khi muốn thử yêu cầu tự nhiên qua AI, làm theo [hướng dẫn Agent Bridge](../phase2/agent-bridge/README.md). Model chỉ đổi sau khi bấm **Áp dụng đề xuất**. Không dán API key vào app hoặc vào chat.

Xác nhận mở cửa sổ ở preview 1 không thay thế việc kiểm thử khung xem và kết nối Agent trên Windows ở bản này. Chưa kiểm độ vừa switch hay chạy máy in.
