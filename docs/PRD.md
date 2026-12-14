# PRD v0.1 · Prompt to Print

**Ngày:** 13/12/2026 | **Trạng thái:** Phase 0, bản đề xuất để triển khai | **Kho mã:** `prompt-to-print` (Public)

## 1. Sản phẩm và phạm vi

Ứng dụng desktop dùng [Native Shell (NSH)](https://nsh.dev/) để người dùng mô tả mẫu, chỉnh hình học, chuẩn bị in và cuối cùng gửi lệnh in trong một cửa sổ. Đối tượng MVP là người làm mẫu in FDM cần thiết kế có thể lặp lại mà không phải học CAD chuyên sâu. Windows x64 là nền tảng MVP. Dùng tiếng Việt cho câu lệnh Agent; tên vật liệu và profile giữ nguyên theo nguồn chính thức.

**Giả định phạm vi:** Link yêu cầu là [Bambu Studio](https://bambulab.com/en/download/studio); Wilcom EmbroideryStudio chỉ xuất hiện ở tên link. PRD ưu tiên luồng in 3D, không định làm phần mềm thêu. Mốc đầu tiên hỗ trợ một máy, không cố thay toàn bộ Bambu Studio.

**Ca chuẩn:** “Tạo vỏ clicker dùng switch cơ, đổi chữ trên nắp thành DEMO.” App hỏi kích thước switch hoặc nạp bộ tham số đã đo, dựng thân và nắp, cho chỉnh chữ/độ hở, xuất 3MF, chọn Bambu Lab A2L 0,4 mm và xem đường chạy trước khi in. Chưa biết switch thực tế thì dùng fixture có nhãn *chưa xác minh độ vừa*, không kết luận lắp vừa.

## 2. Trải nghiệm bắt buộc

| Bước | Yêu cầu MVP |
| --- | --- |
| Tạo | Nhập yêu cầu bằng tiếng Việt. Agent hỏi thông số thiếu và tạo bản xem trước. Tạo mẫu cơ khí đơn giản từ preset có tham số; không dựa vào mesh AI tự do. |
| Chỉnh | Xoay/zoom, xem kích thước mm, đổi tên/biến dạng qua bảng tham số, chỉnh chữ, undo/redo, lưu và mở lại. “Đổi DEMO” không được đổi lỗ switch. |
| Kiểm tra | Báo mesh hở, tự cắt, chi tiết quá mỏng hoặc vượt vùng in. Nêu chính xác chi tiết và trường lỗi. Có thể lưu bản thiết kế dù chưa đủ điều kiện gửi máy. |
| Chuẩn bị | Chọn máy, nozzle, vật liệu và preset in tương thích. Slice nền có hủy, preview theo layer và ước tính vật liệu/thời gian. Thay model hoặc profile làm bản slice cũ mất hiệu lực. |
| In | Chỉ bật sau khi xác minh tích hợp chính hãng với thiết bị thật. Trước khi gửi: xác nhận tên máy, preset, vật liệu và bản preview hiện tại. Phân biệt rõ đã xuất, đã bàn giao, máy đã nhận lệnh và đang in. |

**Ngoài phạm vi MVP:** Thêu; sinh đồ họa hữu cơ từ ảnh; nhiều hãng máy; AMS nhiều màu, auto-support nâng cao, cloud sync, marketplace, in hàng loạt không xác nhận và công bố tương thích toàn bộ thư viện Bambu.

## 3. Kiến trúc đề xuất

- **NSH + Rust:** NSH dựng cửa sổ, chat, editor tham số, cài đặt và trạng thái job. Rust giữ mô hình dự án, undo/redo, lưu trữ và điều phối worker. Kiểm chứng khả năng tích hợp viewport GPU trên Windows ở Phase 0. Nếu chưa chạy được viewport nhúng, dùng preview native có giới hạn để thử nghiệm và ghi rõ hạn chế; không tự chuyển sang framework khác.
- **Agent:** Adapter riêng cho nhà cung cấp mô hình. Đầu ra là lệnh có schema và danh sách cho phép (ví dụ: đặt kích thước, khoét lỗ, đặt chữ), không phải mã tùy ý. Kiểm tra đơn vị, giới hạn hình học và quyền trước khi áp dụng. Không cấp agent shell, truy cập tệp tùy ý hay API gửi lệnh in. Hiện phần dữ liệu gửi ra ngoài; thiết kế không tự tải file CAD lên nhà cung cấp.
- **CAD:** Dùng bộ dựng hình xác định cho fixture clicker, có phép tạo khối, khoét, đùn chữ và bo mép cơ bản. Chọn kernel bền vững sau spike so sánh dung sai, boolean, giấy phép và đóng gói. Project gốc lưu tham số; model 3MF chứa hình học; gói in là đầu ra riêng theo máy. Không coi mở được 3MF là xác nhận profile hợp lệ.
- **Slice:** Adapter gọi CLI đã cài tại máy người dùng, kiểm tra phiên bản, giới hạn thời gian, kích thước file và dung lượng giải nén. Sử dụng bộ cấu hình máy/quy trình/vật liệu đã resolve kế thừa; kiểm tra vùng cấm của bàn in. Cố định phiên bản cho test. Chưa bundle engine hoặc plugin cho tới khi rà giấy phép.
- **In:** Adapter tách biệt. Đường dự phòng là bàn giao sang công cụ Bambu được hỗ trợ hoặc xuất gói in cho luồng chính hãng; không gọi đó là “in ngay trong app”. In trực tiếp chỉ bật sau khi xác minh hỗ trợ A2L/firmware, điều khoản và quyền. Không bypass cơ chế xác thực, lưu credential trong kho bảo mật hệ điều hành, không ghi khóa vào log, không tự gửi lại khi chưa rõ máy đã nhận chưa. Mỗi lần xác nhận gắn với đúng máy, profile và hash của job.

## 4. Lộ trình và điều kiện chuyển phase

| Phase | Bàn giao | Điều kiện qua phase |
| --- | --- | --- |
| **0 · PRD và khả thi** | PRD, repo public, nhật ký; spike NSH trên Windows và slice một fixture qua CLI | Xác nhận đúng phạm vi Bambu Studio. Mở được app native, thử viewport, khóa phiên bản và chứng minh fixture slice được offline. Xác nhận máy/nozzle/firmware và dữ liệu switch trước test thực tế. |
| **1 · Agent → CAD** | Chat tiếng Việt, preset clicker, bảng tham số và preview | Tạo thân/nắp; đổi DEMO không làm lệch lỗ switch; undo và lưu/mở lại cho kết quả xác định. Test 3 lần từ đầu với fixture. |
| **2 · Kiểm tra và xuất 3MF** | Kiểm tra hình học, lưu project, xuất 3MF hình học | Hai chi tiết kín, đúng mm và đúng hướng; tệp mở lại trong app đối chứng, kích thước sai lệch không quá 0,1 mm so với dữ liệu chuẩn. |
| **3 · Slice trong app** | Một preset A2L 0,4 mm + vật liệu đã xác nhận, preview layer | Slice lặp lại trên cùng bản engine và profile; invalid profile bị chặn với lý do rõ, không mất model; chỉnh model làm mất hiệu lực kết quả cũ. |
| **4 · In từ app** | Adapter in trực tiếp, xin xác nhận, trạng thái job | In thật mẫu ở A2L bằng luồng được hỗ trợ; xem preview, gửi một lần, máy xác nhận, lắp thử switch. Kiểm tra mất kết nối không làm in trùng. Nếu cổng tích hợp chưa qua, giữ bàn giao chính hãng và ghi chính xác chưa in trực tiếp. |

## 5. Đo lường và nhật ký

- Mục tiêu pilot: hoàn thành luồng từ prompt đến bản slice hợp lệ trong **≤10 phút** cho fixture đo sẵn, trong **3/3 lần** chạy kiểm thử trên máy mục tiêu. Đây là mục tiêu, chưa phải kết quả.
- Test hồi quy: profile sai máy/nozzle, đổi size sau slice, mesh hở, dữ liệu sai đơn vị, tệp 3MF lỗi và mất kết nối sau gửi; tất cả phải dừng đúng chỗ và giữ model. Trước khi bật in trực tiếp, test in thật và kiểm tra độ vừa/lực bấm.
- Mỗi phiên append một mục vào `NHAT-KY-Prompt-to-Print.md` (hoặc `docs/DEVLOG.md` trong repo): ngày, phase, thay đổi, quyết định, tệp/commit, ca test và kết quả, lỗi tồn, bước kế. Phân biệt **đã kiểm thử thật**, **giả lập**, **chưa kiểm**. Không đưa bí mật hoặc mã truy cập máy vào repo/log.
- GitHub: README mô tả phạm vi, PRD và nhật ký commit trước code. Kho mã công khai, không đưa dữ liệu cá nhân, thông tin đăng nhập hoặc mẫu khách hàng lên repo. Qua từng phase bằng bản demo và tiêu chí nghiệm thu, không đánh dấu xong vì chỉ đã dựng giao diện.

### Yêu cầu cập nhật desktop · 14/12/2026

- Windows kiểm tra phiên bản mới trong nền, không cản mở app khi mất mạng và không gửi nội dung thiết kế. Người dùng có thể tắt tự động kiểm tra và kiểm tra thủ công.
- Chỉ tải và xếp lịch cài gói Windows có manifest ký hợp lệ, đúng phiên bản mới hơn và đúng kênh. Chỉ tải sau khi người dùng xác nhận thư mục cài riêng trong phiên hiện tại; sau đó cài lúc thoát, không tự khởi động lại. Bản không có khóa công khai chỉ dẫn đến GitHub Releases.
- Giữ app ID và dữ liệu nháp đã lưu. Không tự ghi đè bản nháp; chỉ coi hoàn tất sau khi chạy ca nâng cấp và lỗi chữ ký/mạng trên Windows.

## 6. Nguồn và giả định kỹ thuật

- [NSH Docs](https://nsh.dev/docs/) · [NSH Embedding](https://nsh.dev/docs/embedding/). NSH là bộ dựng UI/app native, không phải CAD kernel, slicer, driver hay runtime AI thay thế.
- [Bambu Studio CLI](https://github.com/bambulab/BambuStudio/wiki/Command-Line-Usage) · [Profile A2L 0.4 chính thức](https://raw.githubusercontent.com/bambulab/BambuStudio/master/resources/profiles/BBL/machine/Bambu%20Lab%20A2L%200.4%20nozzle.json). Tài liệu xác nhận hướng tích hợp CLI; chưa kiểm chứng build cụ thể trên Windows của người dùng.
- [Giấy phép Bambu Studio](https://github.com/bambulab/BambuStudio#license) · [Cơ chế xác thực máy in](https://blog.bambulab.com/firmware-update-introducing-new-authorization-control-system-2/). Rà AGPLv3 và phần mạng không tự do trước khi phân phối. Không mặc định có API in trực tiếp khả dụng.
