# Phase 0 · Kiểm tra trên Windows

**Trạng thái:** Chủ dự án xác nhận mở được EXE portable ở preview 1. Chưa xác nhận các bước còn lại trên Windows. Các bước dưới đây không kết nối hoặc khởi động máy in.

Dùng Windows 11 có phiên desktop, NSH 0.9.0, Rust/MSVC, Visual Studio C++ Build Tools và Windows SDK. Để có mẫu đối chứng, chạy `nsh init viewport-probe --template mixed` ở thư mục thử nghiệm riêng rồi vào thư mục ứng dụng có `nsh.json`. Không khởi tạo đè lên repo.

```powershell
nsh -V
nsh check
nsh test
nsh test --target windows
nsh run --target windows
# Đóng cửa sổ đang chạy rồi thử bản đóng gói.
nsh package --target windows --run
```

- [ ] App chạy ở bản dev và từ EXE trong ZIP sau khi giải nén bên ngoài thư mục build. Lưu số test và phiên bản NSH.
- [ ] [gpuView](https://nsh.dev/modules/nsh/#gpuview) tích hợp sẵn không vẽ GPU trên Windows bản 0.9.0. Thử Rust/wgpu trong [chương trình con HWND native](https://nsh.dev/docs/native-components/). Giữ phần xác nhận ngoài viewport để tránh HWND che overlay của NSH. Kiểm tra mesh bất đối xứng, orbit, zoom, resize, minimize/restore và DPI 100%/150% trên cả hai bản.
- [ ] Giả lập GPU không khả dụng: hiện preview tĩnh hoặc wireframe có nhãn; vẫn chỉnh được tham số, không cho gửi in. Không đánh dấu GPU đạt.
- [ ] Với Bambu Studio đã cài, kiểm tra binary có tùy chọn CLI trên bản Windows thực tế. Theo [wiki CLI](https://github.com/bambulab/BambuStudio/wiki/Command-Line-Usage), dùng cấu hình máy, process và filament đã resolve để slice fixture hình học. Mở lại gói kết quả, xem đường chạy theo lớp, xác nhận đúng profile A2L 0,4 mm và không gửi job vật lý.
- [ ] Ghi ngày, commit, bản Windows, GPU/driver, phiên bản app/CLI, kết quả, SHA-256 của ZIP thử, lỗi và bước tiếp theo vào nhật ký. Ẩn thông tin tài khoản, đường dẫn cá nhân, mã thiết bị và bí mật trước khi chia sẻ.

[NSh CLI](https://nsh.dev/docs/cli/) · [Windows](https://nsh.dev/docs/windows/) · [Kiểm thử](https://nsh.dev/docs/testing-and-trace/) · [Đóng gói](https://nsh.dev/docs/packaging/)

## Cập nhật Windows x64 · hồ sơ thử nghiệm

Dùng một tài khoản Windows thử nghiệm, không dùng dữ liệu thiết kế thật. Hai ZIP giải nén ở hai nơi vẫn dùng chung vùng lưu của cùng app ID. Không dùng cách giải nén ZIP mới đè lên bản đang chạy.

- [ ] Mở preview cũ, đổi thân thành 34 mm, chữ thành COCA, giữ lỗ 14 mm, bấm **Lưu nháp** rồi đóng app.
- [ ] Mở bản có cập nhật. Chọn **Mở bản lưu** trước khi lưu mới và kiểm tra lại cả ba thông số. 3MF chỉ là hình học, không phải bản dự án có thể chỉnh sửa.
- [ ] Với hai package thử dùng khóa ký riêng và feed thử đã xác thực: mở bản cũ, xác nhận quá trình kiểm tra/tải không chắn editor và không khởi động lại. Chờ báo sẵn sàng, đóng, mở lại, đối chiếu phiên bản và bản nháp.
- [ ] Lặp lại với mạng bị ngắt, manifest sai chữ ký, file sai SHA-256, bản cũ/cùng phiên bản và thư mục không ghi được. Bản đang chạy phải còn mở được; không cho cài artifact chưa xác thực. Chạy lại các ca này khi đổi runtime NSH hoặc cách đóng gói.
