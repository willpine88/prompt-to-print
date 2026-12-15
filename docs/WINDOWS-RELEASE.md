# Phát hành Windows x64 · kênh preview

Quy trình này dành cho người bảo trì. Bản dùng thử **không ký** kiểm tra được phiên bản mới nhưng tải và cài **thủ công**. Không bật tự cài bằng khóa thử. Tham khảo [UPDATES.md](UPDATES.md) về xác nhận cài khi đóng và rủi ro thay toàn bộ thư mục.

## Chạy trên Windows tạm của GitHub

1. Kiểm tra commit trên `main`: `version` và `build` trong `phase1/app/nsh.json` phải trùng `VERSION` và `BUILD` ở `src/updates.ts`. Giữ ID ứng dụng. Dùng số preview mới, không tái sử dụng tag/bản nháp đã tồn tại. Xem lại mọi thay đổi, kể cả workflow.
2. Mở **Actions → [Windows preview](https://github.com/willpine88/prompt-to-print/actions/workflows/windows-preview.yml) → Run workflow**, chọn `main`, dán đầy đủ SHA 40 ký tự vào `expected_sha`. **Bỏ chọn `publish`** để chỉ kiểm thử. Workflow không chạy khi push/PR. Lần chạy thử không tải tệp lên, không tạo tag hoặc release.
3. Kiểm tra tab Summary: ngoài test Python, Node, NSH và chữ ký mẫu, phải có đúng tiêu đề cửa sổ kèm phiên bản/build, đóng bình thường, SHA-256 của ZIP. Nếu máy ảo không mở được cửa sổ, coi là chưa đạt; không bỏ qua kiểm tra. Đây không phải xác nhận GPU, cập nhật tại chỗ, slice thực, in hay khớp cơ khí.
4. Khi được phép công bố, chạy lại **đúng SHA** và chọn `publish`. Lần này tạo ZIP mới và kiểm thử lại **chính ZIP đó** trên Windows, không lấy lại file ở lần thử trước. Chỉ ZIP thủ công và `.zip.sha256` được chuyển sang job xuất bản, thời gian giữ artifact là một ngày. Job riêng, không checkout/chạy mã ứng dụng, dùng token GitHub ngắn hạn có quyền ghi nội dung; không cần PAT, API key hay khóa ký cá nhân.
5. Job kiểm tra lại đầu nhánh, từ chối trùng tag/release, tạo bản nháp, đối chiếu đủ hai tệp và mã băm trên GitHub, sau đó mới công khai dưới dạng **pre-release**. Nếu bị chặn sau bước tạo nháp, kiểm tra nháp và quyền của repo trước; không dùng `--clobber`, không tự xóa hoặc sửa một bản đã công bố. Nếu chạy lại phải chạy **toàn bộ** workflow. Không dùng Re-run failed jobs riêng cho bước xuất bản.
6. Mở Releases, đối chiếu tag với commit, tải lại ZIP và đối chiếu SHA-256 với **lần chạy đã xuất bản**. Giải nén vào thư mục riêng mới. Không chép đè thư mục cũ; không để dữ liệu cá nhân bên cạnh EXE. Thực hiện [kiểm thử Windows bằng hồ sơ riêng](WINDOWS-SMOKE.md) trước khi khẳng định đã di chuyển bản nháp hay kiểm chứng được cập nhật. Ghi commit, build, mã băm, môi trường và các bước chưa thử vào nhật ký.

## Chạy cục bộ hoặc khi không cấp được quyền workflow

Từ gốc repo, dùng NSH 0.9.0 kèm runtime Windows x64, TypeScript 7.0.2, Python 3.10+ và Node 24.24.0. Chọn một thư mục đầu ra chưa tồn tại. Chạy phần kiểm thử rồi đóng gói:

```powershell
python -B -m unittest discover -s tools/phase0 -v
$tests = (Get-ChildItem phase1,phase2,phase3 -Recurse -File -Filter '*.test.mjs').FullName
node --test @tests
Push-Location phase1/app
nsh check
nsh test --release
Pop-Location
python -B tools/test-build-windows.py --out dist/manual
Get-FileHash dist/manual/*.zip -Algorithm SHA256
```

Dừng nếu bất kỳ lệnh nào lỗi. Không chỉ định `--out` nếu chỉ muốn test và dọn mọi gói thử. Tệp `.secret` thử nghiệm nằm trong thư mục tạm ngoài repo và bị loại bỏ khi kết thúc. Kiểm thử cố tình đổi một byte manifest, thử sai khóa, kiểm tra không ghi đè, mở các module từ ZIP đã giải nén mà không chạy dịch vụ. ZIP không kèm Node, Bambu Studio hay plugin mạng. Xem [Agent Bridge](../phase2/agent-bridge/README.md), [dịch vụ cắt lớp](../phase3/slicer/README.md) và [kiểm tra gói trong Bambu Studio](../phase4/README.md) về các phần tùy chọn.

ZIP portable chỉ kèm các module dịch vụ chạy bằng Node: `phase2/agent-bridge/server.mjs` và `phase3/slicer/server.mjs` cùng các tệp hỗ trợ. Công cụ dòng lệnh `phase3/slicer/cli.mjs`, mẫu cube, script Python và test nằm trong **mã nguồn**, không nằm trong ZIP. Bản này chỉ cho sao chép đường dẫn gói đã kiểm tra để tự mở trong Bambu Studio. Không gọi Bambu Connect, không gửi lệnh in.

Đóng gói từ Linux **không phải** chạy trên Windows. Kiểm tra mở/đóng đúng EXE đã giải nén trên Windows và đối chiếu hash. Nếu cần đăng thủ công và đã được phép, dùng [GitHub Releases](https://github.com/willpine88/prompt-to-print/releases/new), chọn đúng commit, tag `v<version>`, đánh dấu pre-release, đính kèm hai tệp và **Save draft**. Chỉ công bố sau khi tải lại từ bản nháp, đối chiếu mã băm và kiểm tra đúng tag. Không gửi khóa qua chat hay nhúng token vào đường dẫn.

## Khi có khóa ký thật

Cần chủ dự án phê duyệt nơi giữ khóa và người chịu trách nhiệm trước khi tạo cặp khóa Ed25519 lâu dài. Giữ khóa trên máy ký riêng, ngoài checkout, giới hạn quyền đọc, có bản sao lưu được mã hóa và đã kiểm tra khôi phục. Không đưa khóa riêng vào CI, nhật ký, chat hay gói cài đặt. Đối chiếu khóa công khai với bản đã lưu độc lập trước mỗi lần ký. Nếu mất khóa, phải phát hành bản cài thủ công mới để thiết lập lại tin cậy.

Theo [quy trình ký thủ công](UPDATES.md) trên máy ký thay cho workflow này. Kiểm chứng thêm `latest.json`, `latest.json.sig` bằng `node tools/verify-update.mjs <khóa-công-khai-đã-tin-cậy> <thư-mục-tải-lại>`; kiểm tra URL, dung lượng và SHA-256 ZIP khớp manifest. Không sửa ZIP sau khi ký. Đây là chữ ký manifest NSH, **không phải** Authenticode của EXE. Người dùng phiên bản chưa có khóa phải tải bản tin cậy đầu tiên thủ công.

Nguồn: [NSH 0.9.0](https://github.com/longbridge/nsh/releases/tag/v0.9.0) · [Node 24.24.0](https://nodejs.org/dist/v24.24.0/SHASUMS256.txt) · [trình kiểm tra TypeScript của NSH](https://github.com/longbridge/nsh/blob/v0.9.0/crates/nsh-cli/src/check.rs) · [GitHub workflow_dispatch](https://docs.github.com/actions/managing-workflow-runs-and-deployments/managing-workflow-runs/manually-running-a-workflow) · [GitHub Releases](https://docs.github.com/rest/releases/releases).
