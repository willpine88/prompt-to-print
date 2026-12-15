# Nghiệm thu Prompt to Print

**Phạm vi:** [PRD](PRD.md) yêu cầu chạy trên Windows x64, máy A2L đầu phun 0,4 mm. Tách riêng ba kết quả: **tệp hình học hợp lệ**, **gói cắt lớp xem thử**, **mẫu thật lắp được**. Không dùng kết quả trước thay cho kết quả sau. Các lệnh dưới đây không gửi lệnh in, không mở Connect và không gọi API AI.

## 1. Đối chứng hình học độc lập

Chạy từ gốc repo, Node.js 24.24.0 và Python 3.12. Cài [lib3mf 2.5.0](https://pypi.org/project/lib3mf/2.5.0/) trong môi trường kiểm thử riêng, không cần đóng gói thư viện vào app.

```sh
python3 -m pip install --only-binary=:all: lib3mf==2.5.0
python3 -B tools/qa/verify_3mf.py
```

Bài kiểm thử chạy bộ sinh cube và CLI xuất clicker thật, mỗi mẫu ba lần trong thư mục tạm. Ba lần phải giống từng byte. Mã băm tham chiếu của clicker lấy từ [cac917a](https://github.com/willpine88/prompt-to-print/commit/cac917a38a6fa4ead400b7d32b5e336685c9a35e); chỉ thay khi đã đối chiếu lại thay đổi hình học hoặc định dạng. SDK mở lại tệp ở chế độ nghiêm ngặt, không được cảnh báo. Kiểm tra lưới kín, hướng mặt, đơn vị mm, thể tích có dấu, góc lỗ ở cả hai mặt và chiều cao chữ. Đầu vào sai đơn vị, thiếu một mặt hoặc hỏng ZIP phải bị phát hiện.

| Mẫu | Kết quả cần thấy |
| --- | --- |
| Cube | 20 × 20 × 20 mm; 8 đỉnh, 12 tam giác, 8.000 mm³. |
| Nắp trống, DEMO, COCA | Chung một thân 30 × 30 × 10 mm, lỗ xuyên 14 mm. Nắp 26 × 26 × 2 mm, cách thân 5 mm; chữ cao thêm 0,6 mm. |
| Chữ 2026 | Rộng 34 mm; lỗ 14,2 mm; độ dày 2 mm không đổi. |
| COCA rộng 200 mm | Hình học hợp lệ nhưng hai chi tiết trải rộng 401 mm. Cho phép lưu/xuất; từ chối cắt vì vượt bề rộng 330 mm. |

Mở riêng các tệp hình học bằng trình xem đối chứng trên Windows. Đo từng chi tiết và lỗ, kiểm tra đúng hướng, sai lệch kích thước không quá 0,1 mm. Đây là dung sai **tệp**, không phải dung sai sản phẩm in.

## 2. Chạy thật đến bước xem lớp, không gửi máy

Bài [slice_smoke.py](../tools/qa/slice_smoke.py) chạy trên Linux x64. Cần NSH 0.9.0 trên PATH, Node/Python như trên, cổng loopback 43128 trống và bản [Bambu Studio 02.09.02.65](https://github.com/bambulab/BambuStudio/releases/tag/v02.09.02.65) Linux đã giải nén với nguyên bộ tài nguyên. Đặt `PTP_BAMBU_STUDIO` là đường dẫn tuyệt đối tới `bin/bambu-studio` (không phải AppRun). Chạy ba lượt với HOME tạm, không cần API key:

```sh
for i in 1 2 3; do python3 -B tools/qa/slice_smoke.py || exit 1; done
```

- App NSH chạy headless với bố cục Windows, dùng HTTP thật tới worker cục bộ. COCA rộng 200 mm phải báo vượt bàn, giữ thiết kế và không ghi gói. Sửa về DEMO rộng 30 mm, tạo đúng một gói trong `PromptToPrint/slices`, bấm **Kiểm tra gói cắt lớp** và đối chiếu đường dẫn, SHA-256 trên màn hình với tệp thật, xem mẫu lớp tiếp theo. Sửa chữ rồi hoàn tác không được khôi phục bản slice cũ.
- Kiểm riêng cube qua CLI. Đọc lại ZIP, JSON, XML và G-code của cả hai gói để đối chiếu preset A2L 0,4 / 0,20 Standard / PLA Basic, diện tích chân đế, lớp mỗi 0,2 mm, tổng thời gian và khối lượng ước tính. Kiểm chéo số gram từ chiều dài, đường kính và khối lượng riêng. So chữ hiển thị trong app với gói DEMO.
- Mỗi lần in ra SHA-256 **của chính gói vừa tạo** rồi dọn dữ liệu thử. Không so byte giữa các lần slice: quy trình sắp xếp của slicer có thể đổi vị trí chi tiết và ước tính. Không cộng thêm lượng nhựa tháp làm sạch vào tổng. Thiếu dữ liệu phải hiện “chưa rõ”, không mặc định là 0.

**Đối chứng Linux 15/12/2026:** Python 3.12.16, Node 24.24.0, NSH 0.9.0, lib3mf 2.5.0. Sáu mẫu hình học đạt; ba lượt DEMO qua app cho 50 lớp, 18 phút 40–43 giây và 5,49–5,50 g. Cube qua CLI cho 100 lớp, 19 phút 41 giây và 3,63 g. Đây là **ước tính từ slicer**, không phải thời gian thao tác hay đo trên máy in.

**Không dùng làm lệnh in:** trong thử nghiệm CLI, trường `printer_model_id` trống, có cảnh báo timelapse và thông báo `Invalid T command (T65535)`; môi trường không màn hình không tạo được hình xem trước đầy đủ. SDK đọc được đầu vào hình học nhưng không mở được gói `.gcode.3mf` riêng của Bambu. Không suy diễn từ đó rằng Bambu Studio mở được hay không. Giữ kiểm tra thủ công và chưa bật gửi máy. Đường đùn lấy mẫu trong app không thay thế việc kiểm tra tất cả lớp trong Bambu Studio.

## 3. Điều kiện công bố và chuyển phase

| Mốc | Cần kiểm chứng riêng |
| --- | --- |
| Preview Windows thủ công | Chạy test Node, NSH, Python và kiểm gói trên đúng commit; đối chiếu phiên bản/build, tag, ZIP x64 và SHA-256 sau khi tải lại. Nêu rõ chưa ký và giới hạn xem thử. Thực hiện [kiểm tra Windows](WINDOWS-SMOKE.md) trên ZIP vừa đóng gói. Việc mở được preview cũ không nghiệm thu bản mới. |
| Khôi phục dự án | Trên tài khoản Windows thử, lưu COCA rộng 34 mm, lỗ 14 mm. Nâng bản, **Mở bản lưu** trước khi lưu mới. Xuất dự án, sửa, mở lại tệp dự án; thông số trở về đúng giá trị, tệp hỏng không làm mất mẫu. 3MF không thay tệp dự án chỉnh sửa được. |
| [Cập nhật tự cài](UPDATES.md) | Cần khóa phát hành được bảo quản riêng và hai bản tin cùng khóa. Thử tải bản mới, chấp thuận cài khi thoát trong thư mục riêng, khởi động lại và kiểm tra bản nháp. Thử mất mạng, sai chữ ký/SHA-256, phiên bản cũ, hết quyền ghi và từ chối cài. Bản thủ công không được tự cài. |
| [Agent thật](../phase2/agent-bridge/README.md) | Chỉ sau khi được phép dùng API có phí và với dữ liệu giả. Yêu cầu đổi chữ thành 2026; xem đề xuất trước, bỏ qua, áp dụng, hoàn tác và kiểm tra lỗ không đổi. Thiếu thông số, sai mã hoặc mất mạng không được làm đổi thiết kế. Phản hồi giả lập không chứng minh đã gọi LLM. |
| Bambu Studio trên Windows | Cùng phiên bản và preset: mở cube và clicker trong Preview, đối chiếu toàn bộ lớp, vị trí với vùng cấm, thời gian, nhựa, đúng máy/nozzle và cảnh báo. Sửa model, đổi cấu hình, hủy hoặc lỗi profile phải chặn kết quả cũ và giữ thiết kế. Chạy từ đầu 3/3 lần, mỗi lần ≤10 phút tính từ nhập yêu cầu đến preview hợp lệ, không tính thời gian in ước tính. |
| Máy thật và độ vừa | Chưa có xác nhận chân gắn, ngàm hay hành trình Cherry MX2A. Đo switch thực, thiết kế mẫu thử độ hở và kiểm tra lực bấm, hồi về, độ giữ trước khi nhân bản. Chỉ kiểm thử vật lý sau khi có quyền riêng, đúng máy, firmware và luồng được hỗ trợ. Phải xác nhận theo đúng máy, preset, vật liệu, bản xem trước và hash; trạng thái chưa rõ không tự gửi lại. Xuất gói không phải đã in. |

Ghi từng lượt vào [nhật ký](DEVLOG.md): ngày, commit, build, môi trường, đầu vào, phiên bản engine/preset, số lớp, ước tính, SHA-256, trạng thái **đạt / lỗi / chưa thử** và phần cần kiểm tiếp. Loại mã ghép nối, khóa API, đường dẫn cá nhân và định danh thiết bị.
