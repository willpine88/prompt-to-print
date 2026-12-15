# Cắt lớp cục bộ cho A2L · Phase 3

**Mục đích: xem thử, không gửi lệnh in.** Cần Node.js 24 (đã thử 24.24.0) và [Bambu Studio 02.09.02.65](https://github.com/bambulab/BambuStudio/releases/tag/v02.09.02.65) x64 riêng trên máy. Không cần tài khoản, máy in, khóa API hay plugin mạng. Prompt to Print không đóng gói engine, preset hay plugin của Bambu.

## Windows x64

Đã kiểm tra mã băm bản Windows và 17 tệp cấu hình gốc. Chưa chạy engine trực tiếp trên Windows.

1. Tải [ZIP Bambu Studio x64 đã khóa phiên bản](https://github.com/bambulab/BambuStudio/releases/download/v02.09.02.65/Bambu_Studio_v02.09.02.65-20261207204539.zip) vào Downloads. Dùng ZIP chính hãng này, không trộn tệp từ bản cài khác. Giữ nó ngoài thư mục cập nhật của Prompt to Print.
2. Mở PowerShell trong thư mục có `phase3`. Kiểm tra rồi giải nén một lần vào thư mục mới:

```powershell
$zip = "$HOME\Downloads\Bambu_Studio_v02.09.02.65-20261207204539.zip"
$expected = "bd011efb3be7dcd3038e78b24469db97e57c21fe08599ad658668261b3f0cd9b"
if ((Get-FileHash -Algorithm SHA256 $zip).Hash -ne $expected) { throw "Sai SHA-256" }
Expand-Archive -LiteralPath $zip -DestinationPath "$HOME\Bambu-02.09.02.65"
```

3. Mỗi phiên chạy hai dòng sau trong cùng cửa sổ PowerShell:

```powershell
$env:PTP_BAMBU_STUDIO = "$HOME\Bambu-02.09.02.65\bambu-studio.exe"
node phase3/slicer/server.mjs
```

4. Trong app, ở **Cắt lớp trên máy**, dán mã 32 ký tự từ terminal rồi bấm **Cắt lớp**. Mã này chỉ dùng cho dịch vụ cắt lớp, khác mã Agent. Giữ kín, không chuyển sang tệp nhật ký. Dừng dịch vụ bằng Ctrl+C.
5. Dùng **Mẫu trước / Mẫu sau** để xem một số lớp. Gói cục bộ nằm trong `%USERPROFILE%\PromptToPrint\slices\`. Mỗi lần thành công lưu tệp mới; có thể dọn các bản cũ khi không cần. Đổi mẫu hoặc cấu hình phải cắt lại.

## Linux x64 · kiểm tra từ mã nguồn

Tải [AppImage Ubuntu 24.04 đúng phiên bản](https://github.com/bambulab/BambuStudio/releases/download/v02.09.02.65/BambuStudio_ubuntu24.04-v02.09.02.65-20261208142859.AppImage) rồi giải nén ở thư mục riêng, không cần FUSE hay cài hệ thống. Các SHA-256 lấy từ [thông tin phát hành của Bambu Lab](https://api.github.com/repos/bambulab/BambuStudio/releases/tags/v02.09.02.65).

```sh
# Chạy từ thư mục gốc repo
app="$HOME/Downloads/BambuStudio_ubuntu24.04-v02.09.02.65-20261208142859.AppImage"
echo "7a94fed5e851157dd6ec18877a7657dd6d6407284c592736d3144555ed5bc04c  $app" | sha256sum -c - || exit 1
chmod u+x "$app"
studio=$(mktemp -d)
(cd "$studio" && "$app" --appimage-extract >/dev/null) || exit 1
export PTP_BAMBU_STUDIO="$studio/squashfs-root/bin/bambu-studio"
node phase3/slicer/server.mjs
```

Trong repo, kiểm thử riêng không cần giao diện. Chạy sau khi đã đặt `PTP_BAMBU_STUDIO`. CLI chỉ nhận khối chuẩn hoặc thông số clicker, không nhận đường dẫn do phía gọi cung cấp.

```sh
node --test phase3/slicer/*.test.mjs
python3 tools/phase0/cube.py
node phase3/slicer/cli.mjs cube
node phase3/slicer/cli.mjs clicker
node phase3/slicer/cli.mjs clicker '{"width":34,"depth":30,"height":10,"wall":2,"switchCutout":14,"label":"COCA"}'
PTP_TEST_REAL_SLICE=1 node --test phase3/slicer/*.test.mjs
```

## Mức kiểm tra và giới hạn

- Bộ duy nhất: **Bambu Lab A2L 0.4 nozzle** + **0.20mm Standard @BBL A2L** + **Bambu PLA Basic @BBL A2L 0.4 nozzle**, bàn Textured PEI Plate. Kiểm tra mã băm tệp chạy chính (Windows kiểm thêm DLL chính) và từng tệp cấu hình. Luôn xác minh toàn bộ ZIP/AppImage khi cài; các kiểm tra lúc chạy không thay thế bước này.
- [Hồ sơ gốc A2L](https://github.com/bambulab/BambuStudio/blob/v02.09.02.65/resources/profiles/BBL/machine/Bambu%20Lab%20A2L%200.4%20nozzle.json) ghi đè các mảng kế thừa. Phiên bản này có `bed_exclude_area: []`, vùng in 330 × 320 × 325 mm. Không ghép thêm vùng loại trừ từ hồ sơ cha. Phải nạp cả năm mẫu G-code trong `include`; chỉ gộp `inherits` sẽ dùng sai chu trình đầu/cuối.
- Dịch vụ chỉ lắng nghe `127.0.0.1:43128`, nhận `POST /v1/slice` JSON `{profile:"a2l-04-pla-020",spec:ClickerSpec}` kèm `Authorization: Bearer <mã phiên>`. Giới hạn 2 KiB, một công việc, 90 giây. Từ chối yêu cầu có Origin, Host khác, đường dẫn, tùy chọn CLI hay mẫu không hợp lệ. Không tự thử lại. Ngắt kết nối hủy tác vụ đang chạy.
- Worker tự dựng 3MF từ cùng mã hình học với app. Kiểm tra bố trí ban đầu trước khi [CLI chính hãng](https://github.com/bambulab/BambuStudio/wiki/Command-Line-Usage) tự sắp lại các phần. Không tự đổi tỷ lệ hay hồ sơ. Kiểm tra lại từng chi tiết, kích thước và vị trí sau sắp xếp; từ chối nhiều bàn, đối tượng bị bỏ qua hoặc đường đùn ngoài bàn.
- Mỗi tác vụ dùng thư mục tạm riêng. Giới hạn hình học 1 MiB, gói 64 MiB, tổng dữ liệu giải nén 96 MiB. Đọc trực tiếp các phần ZIP, kiểm CRC, đối chiếu hồ sơ, 5 mẫu, checksum G-code và đường đùn từng chi tiết. `verified: true` chỉ xác nhận các kiểm tra tệp này, không có nghĩa là máy đã nhận lệnh hoặc gói an toàn để in.
- Xem tối đa 20 lớp trải đều, mỗi lớp tối đa 500 đoạn đùn thẳng. Không phải mô phỏng toàn bộ chuyển động. Thời gian (giây) và nhựa (gam) lấy từ `Metadata/slice_info.config` của bàn duy nhất; ưu tiên tổng khối lượng, không cộng lại lượng tháp xả. Thiếu số liệu thì trả `null`, không ngầm coi bằng 0. Đây là ước tính từ slicer, không phải khối lượng riêng của vật thể hoặc vật liệu tiêu hao thực tế.
- `PROFILE`: dùng đúng bản và cấu hình gốc, không đổi tên preset khác để lách kiểm tra. `UNAVAILABLE`: kiểm tra đường dẫn tuyệt đối tới tệp chạy và bộ tệp đi kèm. `OVERBED`: chỉnh lại kích thước. `INVALID_PLATE`: giữ nguyên bản thiết kế, không bàn giao gói chưa xác minh.

## Nhật ký xác minh · 15/12/2026

Linux x64, máy thử Debian 13, gói Ubuntu 24.04 kể trên. Chạy 3 lần cho mỗi mẫu bằng CLI, đối chiếu ước tính trong siêu dữ liệu với đầu ra. Mã băm từng gói khác nhau; vị trí do Bambu Studio tự sắp xếp có thể đổi giữa các lần.

| Mẫu | Kết quả thực tế của CLI | Ước tính mỗi bàn |
| --- | --- | --- |
| Khối Phase 0, cạnh 20 mm | 3/3, 1 chi tiết, 100 lớp | 19 phút 41 giây, 3,63 g |
| Clicker DEMO 30 × 30 × 10 mm | 3/3, thân và nắp, 50 lớp | 18 phút 40–42 giây, 5,49–5,50 g |
| Clicker COCA rộng 34 mm | 1/1, thân và nắp, 50 lớp | 19 phút 46 giây, 6,17 g |
| Clicker COCA rộng 200 mm, thành 2 mm | Hình học xuất được nhưng tổng bề ngang 401 mm: chặn trước khi chạy slicer | Không có |

Đã hủy một tiến trình Bambu Studio thật giữa chừng và xác nhận tiến trình dừng, không còn tệp tạm hay kết quả. Không đóng gói bất kỳ tệp cắt thử nào.

**Giới hạn còn mở:** [CLI của nhà sản xuất](https://github.com/bambulab/BambuStudio/blob/v02.09.02.65/src/BambuStudio.cpp#L2704-L2720) tìm mã máy ở `machine_full`; bản portable để trống `printer_model_id` trong siêu dữ liệu. Hồ sơ dự án vẫn ghi đúng A2L, nozzle, vật liệu và quy trình. CLI trả thành công nhưng bộ phân tích của Bambu báo `Invalid T command (T65535)` ở đoạn kết gốc, cảnh báo timelapse và không tạo ảnh thu nhỏ khi thiếu màn hình. Không sửa G-code hay tự điền mã máy. Chưa đối chiếu trong Bambu Studio Preview trên Windows, chưa thử firmware, gửi máy hoặc in thật. Hãy dùng mẫu hình học để kiểm tra lại trong Bambu Studio, không dùng gói thử này để chạy máy.
