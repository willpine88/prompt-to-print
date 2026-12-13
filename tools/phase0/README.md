# Fixture 3MF cho Phase 0

Từ thư mục này chạy với Python 3.8 trở lên:

```powershell
python -B cube.py
python -B -m unittest -v
```

`cube-20mm.3mf` sẽ xuất hiện cạnh script. Đây là khối lập phương 20 mm chứa **hình học**, không có máy, vật liệu, profile, đường chạy hoặc lệnh in. Hai test kiểm nội dung ZIP/XML, đơn vị, mesh kín và kích thước. Test độc lập này không chứng minh Bambu Studio đọc, slice hoặc in được tệp. Xem [Windows smoke test](../../docs/WINDOWS-SMOKE.md) cho bước tiếp theo.
