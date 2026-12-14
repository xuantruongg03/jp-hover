# Dữ liệu từ điển Nhật–Việt ngoại tuyến

Các tệp dữ liệu nén trong thư mục này là bản chuyển đổi của hai nguồn dưới đây. Bản dữ liệu kết hợp được phân phối theo [Creative Commons Attribution–ShareAlike 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/). Khi chia sẻ lại dữ liệu đã chỉnh sửa, hãy giữ ghi công, nêu thay đổi và sử dụng cùng giấy phép. Các tác giả gốc không bảo trợ tiện ích này.

- [Từ điển Nhật – Việt Bunchaway](https://github.com/bunchaway/tu-dien-nhat-viet) của **bunchaway** cung cấp mục từ và nghĩa tiếng Việt. [Tải final.csv](https://raw.githubusercontent.com/bunchaway/tu-dien-nhat-viet/main/final.csv). SHA-256 `8b25e5e841c47c61bd77c8c6dc959ac325330a484500387677cec04a34d2377c`.
- [JMdict](https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project) © James William Breen and the Electronic Dictionary Research and Development Group (EDRDG). [Thông báo bản quyền và giấy phép](https://www.edrdg.org/edrdg/licence.html). Dùng thông tin cách đọc, từ loại và mức độ phổ biến từ bản JMdict ngày 07/12/2026, qua [jmdict-simplified của scriptin](https://github.com/scriptin/jmdict-simplified/releases/tag/3.6.2%2B20261208010459). [Tải bản JSON nén](https://github.com/scriptin/jmdict-simplified/releases/download/3.6.2%2B20261208010459/jmdict-eng-3.6.2%2B20261208010459.json.tgz). SHA-256 `e7c338cdec0beea69fc26d6274a41ad9db1a94719ad9b3285df9f2efd41419d0`.

Gói có kèm [tài liệu JMdict](JMdict.txt), [giấy phép EDRDG](EDRDG-LICENSE.txt) và [toàn văn CC BY-SA 4.0](CC-BY-SA-4.0.txt). Hai tài liệu EDRDG được chuyển thành văn bản thuần, bỏ thanh điều hướng và thành phần tương tác.

## Thay đổi và tái tạo

ZYNO Nihon chuẩn hóa Unicode, loại các dòng không có chữ Nhật hoặc nghĩa phù hợp, tách một số biến thể, gộp khóa trùng, nối với cách đọc JMdict theo chính tả và giới hạn cách đọc, rồi tạo chỉ mục cho chữ Nhật, kana và nghĩa Việt. Không dùng bản dịch tiếng Anh của JMdict. Một từ có thể có nhiều cách đọc và nhiều nghĩa. Việc ghép tự động không xác định chắc chắn cách đọc tương ứng với từng nghĩa.

Gói chứa 358.558 mục, gồm 344.460 mục có cách đọc (kể cả từ viết bằng kana). Các mục trùng với từ điển cơ bản của tiện ích không phải mục mới độc lập.

Đặt hai tệp tải về ở ngoài thư mục tiện ích. Chạy lệnh dưới đây từ thư mục gốc dự án bằng Node.js 24, thay hai đường dẫn bằng vị trí thực. Trình tạo kiểm tra SHA-256 trước khi ghi. Nếu tệp CSV trên nhánh main thay đổi, cần đối chiếu nội dung và giấy phép trước khi cập nhật mã kiểm tra.

```sh
node scripts/build-lexicon.cjs /path/to/final.csv /path/to/jmdict-eng-3.6.2+20261208010459.json.tgz
```

Tệp `index.gz` chứa các cặp số 32 bit little-endian (mã băm, vị trí bản ghi). Mỗi tệp đánh số chứa tối đa 4.096 bản ghi JSON nén gzip. Mỗi bản ghi lưu từ, các cách đọc, nghĩa Việt, mã từ loại và cờ thông dụng.
