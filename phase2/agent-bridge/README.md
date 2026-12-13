# Agent Bridge · chỉnh clicker bằng đề xuất AI

**Tùy chọn.** Lệnh theo mẫu, lưu nháp và xuất 3MF của ứng dụng vẫn chạy cục bộ mà không cần Bridge, Node.js hay API key. Bridge chỉ đề xuất thay đổi cho mẫu clicker hiện tại. Nó không tự áp dụng, không đọc file dự án, chạy mã, cắt lớp hay gửi lệnh in.

## Bật Agent trên Windows

1. Cài [Node.js 24 LTS](https://nodejs.org/) bản cập nhật mới nhất (tối thiểu 24.5). Giải nén **toàn bộ** gói; giữ nguyên bố cục thư mục. Mở PowerShell tại thư mục chứa cả `phase1` và `phase2`. Nếu phiên PowerShell này đã có biến môi trường `OPENAI_API_KEY`, chạy:

   ```powershell
   node .\phase2\agent-bridge\server.mjs
   ```

   Nếu chưa có, dùng đoạn sau để nhập API key riêng trong phiên, không điền khóa vào dòng lệnh, app, mã nguồn hay chat:

   ```powershell
   $secret = Read-Host 'OpenAI API key' -AsSecureString
   try {
     $env:OPENAI_API_KEY = ([pscredential]::new('agent', $secret)).GetNetworkCredential().Password
     node .\phase2\agent-bridge\server.mjs
   } finally {
     Remove-Item Env:OPENAI_API_KEY -ErrorAction SilentlyContinue
     $secret.Dispose()
   }
   ```

2. Giữ PowerShell mở. Chọn **Dùng Agent Bridge** trong ứng dụng. Dán **mã phiên 32 ký tự** từ cửa sổ Agent, không dán API key. Giữ kín mã này vì ai có mã trên cùng máy có thể gọi API qua Bridge trong phiên.
3. Thử “Tăng chiều rộng thêm 2 mm” hoặc “Đổi chữ trên nắp thành 2026”. Khi **Gửi yêu cầu**, lệnh và 6 thông số hiện tại (kể cả chữ trên nắp) sẽ được gửi tới OpenAI và **có thể phát sinh phí API**. Không nhập dữ liệu nhạy cảm. Kiểm tra thay đổi trước khi **Áp dụng đề xuất** hoặc **Bỏ qua**. Nếu Agent hỏi lại, nhập lại lệnh đủ thông số bằng số, đơn vị mm; Bridge không giữ lịch sử trò chuyện.
4. Nhấn **Ctrl+C** trong PowerShell để tắt. Mỗi lần mở Bridge sinh mã mới. Nếu lỗi kết nối, kiểm tra Node, cổng, mã phiên và quyền truy cập API; không mở cổng ra mạng. Khi lỗi, mẫu không đổi. Muốn dùng lệnh theo mẫu, chọn chế độ cục bộ riêng.

Mặc định dùng [gpt-5.4-mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini). Có thể đặt `$env:PTP_OPENAI_MODEL = 'gpt-6.3-astra'` **trước** khi chạy để chọn [GPT-6.3 Astra](https://developers.openai.com/api/docs/models/gpt-6.3-astra) nếu tài khoản API cho phép. [Xem giá API](https://openai.com/api/pricing/). Hai lựa chọn này độc lập với model dùng để viết mã ứng dụng.

## Giao thức và ranh giới

- Node.js chỉ nghe tại `127.0.0.1:43127`. Chỉ nhận `POST /v1/propose` dạng `application/json`, không có header Origin, với `Authorization: Bearer <mã phiên>`. Không bật CORS, không dùng khi máy hoặc proxy cục bộ không đáng tin cậy.
- JSON chỉ có `prompt` (1–512 ký tự) và `current` gồm `width`, `depth`, `height`, `wall`, `switchCutout`, `label`. Kiểm tra bằng `phase1/app/src/model.ts`. Tối đa 8 KiB, một yêu cầu tại một thời điểm, chờ nhà cung cấp 28 giây, phản hồi tối đa 64 KiB.
- HTTP 200: `{"kind":"proposal","spec":...}` hoặc `{"kind":"clarify","question":"..."}`. Câu hỏi được chọn từ danh sách cục bộ. Lỗi trả mã khác 200 và `{"error":"..."}`, không trả văn bản thô từ nhà cung cấp. Không tự thử lại hay chuyển sang phân tích ngoại tuyến.
- Dùng [Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create) với [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs), `store: false`, không công cụ. Đây không phải cam kết không lưu giữ dữ liệu ở phía nhà cung cấp. Không cho máy khách chọn URL, model hay API key. Chỉ ghép trường đã kiểm tra vào bản sao và đối chiếu quy tắc hình học. Lớp kiểm tra bảo thủ có thể từ chối câu phức tạp; hãy thử từng thay đổi một, với số đo đích cụ thể.
- Từ thư mục gốc của **repo**, chạy `node --test phase2/agent-bridge/bridge.test.mjs`. Kiểm thử dùng HTTP loopback thật và giả lập phản hồi OpenAI; không cần khóa, không tính phí. Kết quả không xác nhận API trực tiếp hay khả năng lắp switch.
