# Cập nhật Windows x64

**Cài lần đầu:** bản cũ không thể tự thêm trình cập nhật. Tải trọn gói Windows từ [GitHub Releases của dự án](https://github.com/willpine88/prompt-to-print/releases), giải nén vào thư mục riêng, mở `Prompt to Print.exe` bên trong. Giữ nguyên thư mục `nsh` và mọi tệp đi kèm.

**Chỉ để các tệp ứng dụng trong thư mục cài.** Khi cài bản mới, NSH thay nội dung thư mục này. Không đặt EXE rời vào Desktop, Documents hay thư mục lưu thiết kế. Giữ mọi tệp cá nhân ở nơi khác. Dừng Agent Bridge và lưu nháp trước khi đóng app để cập nhật.

## Dùng trong ứng dụng

- Trên thanh trạng thái có phiên bản, số build, **Kiểm tra** và nút **Tự kiểm tra: Bật/Tắt**. Tùy chọn được lưu trên máy. Mặc định app tự kiểm tra lúc mở và sau mỗi 6 giờ nếu vẫn chạy. Khi tắt, chỉ nút **Kiểm tra** mới truy vấn.
- Nếu thấy bản mới, chọn **Cài khi đóng**. Đọc cảnh báo và chọn **Cho phép cài khi đóng (phiên này)** để tự tải, xác minh và chờ cài, hoặc chọn **Để sau**. Chưa cho phép thì không tải gói. Quyền thay thư mục không lưu qua lần mở sau vì các bản giải nén ở nhiều nơi dùng chung cài đặt.
- Tính năng cập nhật chỉ đọc danh sách bản phát hành công khai trên GitHub và tải tệp cập nhật tương ứng. Không gửi thiết kế, câu lệnh, mã phiên hoặc khóa API. Khi mất mạng, app vẫn làm việc được; có thể thử lại sau.
- **Bản Windows có khóa xác minh** nhận bản mới hơn có manifest ký hợp lệ. App kiểm tra chữ ký, mã băm và kích thước trước khi chờ cài lúc người dùng thoát bình thường. Không tự đóng cửa sổ, không tự khởi động lại. Khi bản mới đã chờ cài, không thể hủy hàng đợi bằng nút bật/tắt. Lần mở tới, kiểm tra số phiên bản trên thanh trạng thái. Nếu đóng cưỡng bức hoặc thao tác thay tệp không thành công, lần sau kiểm tra lại.
- **Bản không có khóa**, thư mục chỉ đọc hoặc bản phát hành thiếu tệp ký: chỉ có thông báo kèm nút **Mở GitHub** để tải thủ công. Không chạy EXE từ liên kết. Lỗi xác minh, tải xuống hoặc cài đặt không tự dẫn đến cài thủ công. Chữ ký manifest NSH không phải chữ ký Windows Authenticode.
- Bản nháp duy nhất nằm ngoài thư mục cài, theo ID ứng dụng. Bản cũ và mới trong hai thư mục giải nén vẫn dùng chung bản nháp. Mở app thấy DEMO thì bấm **Mở bản lưu** trước khi bấm **Lưu nháp**. Chỉ nội dung đã lưu mới được giữ lại; 3MF hình học không phải bản sao dự án chỉnh sửa.

## Phát hành cho người bảo trì

1. Dùng NSH 0.9.0 với runtime Windows x64, Python 3.10+ và Node 24. Nâng đồng thời `version`, `build` trong `phase1/app/nsh.json` và `VERSION`, `BUILD` trong `phase1/app/src/updates.ts`. Giữ nguyên ID `app.prompttoprint.studio`. Chạy bộ kiểm thử trước khi đóng gói.
2. Trên máy ký tin cậy, tạo khóa cập nhật một lần bằng `nsh keygen <đường-dẫn-riêng>/update`. Giữ cặp tệp bên ngoài repo. Không đưa `.secret` vào ZIP, log, chat hoặc Git. Sao lưu bí mật có bảo vệ. Mọi bản của một chuỗi cập nhật phải tin cùng khóa. Nếu mất khóa, phân phối lại bản gốc theo cách thủ công; không chuyển sang nhận manifest chưa ký.
3. Từ gốc repo, thay các đường dẫn sau bằng tệp của máy ký. Phải dùng thư mục đầu ra mới.

```text
python tools/build-windows.py --public-key /private/update.pub --signing-key /private/update.secret --out dist/windows
```

Nếu chỉ muốn tạo bản tải thủ công, chạy `python tools/build-windows.py --manual-only --out dist/manual`. Có thể chỉ định `--nsh` và `--license` nếu CLI và giấy phép Apache của SDK không nằm cạnh nhau theo bố cục mặc định. Công cụ chỉ đóng gói, không đăng lên mạng. Bản thủ công không chứa khóa nhận cập nhật; muốn tự cài về sau cần tải thủ công một bản có khóa xác minh.

4. Đăng đủ ZIP `Prompt-to-Print-<version>-windows-x86_64.zip`, `latest.json` và `latest.json.sig` cùng một GitHub Release, tag `v<version>`. Tải tệp xong trước khi công khai. Không thay tên, nén lại, thay tệp hoặc đổi tag sau khi ký. Không phát hành bằng khóa thử. Thử nghiệm ở thư mục riêng và đối chiếu SHA-256 trước khi phân phối.
5. Bản ổn định chỉ theo bản ổn định. Bản `A.B.C-preview.N`, `beta.N`, `rc.N` hoặc `dev.N` theo đúng kênh của nó hoặc nâng lên bản ổn định. Cần đánh dấu prerelease cho tag có hậu tố. Không hạ cấp. App xét tối đa 30 release gần nhất, bỏ qua bản nháp và chọn phiên bản cao nhất có ZIP đúng mẫu. Nếu bản đó chưa có đủ manifest và chữ ký, chỉ báo tải thủ công.

**Kiểm thử Windows cần chạy:** dùng hồ sơ thử riêng, lưu bản nháp khác DEMO, đóng rồi mở; xác nhận giữ dữ liệu. Với bản mới đã ký, thử chờ cài rồi đóng bình thường, mở lại, so số build, chọn **Mở bản lưu**. Thử lỗi chữ ký/tệp hỏng, mạng ngắt, đóng cưỡng bức, tùy chọn tắt, thư mục chỉ đọc và xác nhận app cũ vẫn dùng được. Không kết nối máy in.

[Cập nhật ứng dụng NSH](https://nsh.dev/docs/app-updates/) · [API trình cập nhật](https://nsh.dev/modules/nsh-updater/) · [Lưu dữ liệu theo ID ứng dụng](https://nsh.dev/docs/device-and-environment/)
