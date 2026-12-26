# ZYNO Local 2.3.0 · nghe tiếng Nhật và dịch sang tiếng Việt

## Chọn chế độ

- **Video có lời thoại rõ**. Dùng ZYNO Local không lọc. Khi có phụ đề kèm mốc thời gian, tiện ích vẫn ưu tiên chúng. Trình phát tương thích còn có thể cho tiện ích đọc phần âm thanh đã nạp trước.
- **Nhạc nền liên tục làm dính câu**. Thử ZYNO Local có lọc. So sánh cùng một đoạn 20–30 giây với bản không lọc, chú ý âm cuối, số đếm và tên riêng. Bộ lọc có thể làm mất giọng nhỏ. Âm thanh bạn nghe giữ nguyên.
- **Chỉ muốn dùng Chrome**. Giữ SenseVoice hoặc Whisper như trước. Không cần cài Python. [Hướng dẫn trên trình duyệt](live-audio.md).
- **Chỉ có thể thu tab**. Phải đợi âm thanh phát ra rồi mới nhận dạng. Phụ đề thường trễ hơn khi đọc trước.

## Cài trên máy chạy Chrome

Mở thư mục chứa `manifest.json` và `backend`. Dùng Python 64 bit, khuyến nghị 3.12. Đã thử trên Linux với Python 3.12. Cần kết nối PyPI và GitHub trong lần cài. Không cần tài khoản Hugging Face, khóa API hay GPU.

Windows, trong PowerShell

```powershell
py -3.12 backend/start.py --install
```

macOS hoặc Linux

```bash
python3 backend/start.py --install
```

1. Lệnh tạo môi trường Python trong `~/.zyno`, tải các mô hình còn thiếu, kiểm tra SHA-256 và chạy thử trên CPU. Khi báo thiếu `ensurepip` trên Ubuntu, cài gói `python3-venv` tương ứng với bản Python đang dùng.
2. Đợi dòng **Sẵn sàng tại http://127.0.0.1:17863**. Giữ cửa sổ lệnh mở. Từ lần sau chạy cùng lệnh và bỏ `--install`. Nhấn Ctrl+C để dừng. Chỉ chạy một bản trên máy. Mở địa chỉ trong trình duyệt không phải cách kiểm tra vì dịch vụ chỉ nhận POST từ tiện ích.
3. Vào `chrome://extensions`, bật chế độ nhà phát triển và tải tiện ích đã giải nén. Nếu đang dùng cùng thư mục, bấm **Tải lại**. Tải lại tab video cũ sau khi cập nhật.
4. Dừng phiên phụ đề nếu đang chạy. Trong **Phụ đề âm thanh → Trong trình duyệt → Mô hình**, chọn **ZYNO Local · Nhật → Việt** hoặc **ZYNO Local · Nhật → Việt · Lọc nhạc nền**. Kiểm tra có chữ **sẵn sàng** và bật **Dịch**.
5. Bật **Tự chọn phụ đề và quét nền trên YouTube** và **Tự bật khi mở video YouTube**. Mở video mới. Không cần bấm quét hoặc tạm dừng. Với trang chỉ thu được âm thanh tab, mở tab đó và bấm **Alt+L**. Kiểm tra quyền thu tab khi Chrome yêu cầu.

Mặc định dùng M2M100 1.2B, tổng tệp mô hình khoảng 1,77 GB, chưa tính thư viện Python và RAM khi chạy. Máy ít RAM có thể thêm `--size 418M` vào lệnh cài và mọi lần khởi động, tổng khoảng 0,89 GB. Kết quả bên dưới dùng 1.2B. Có thể đặt `--threads 2` (mặc định) hoặc 1–8 theo CPU. Khi cần gỡ, dừng tiến trình trước. Thư mục `~/.zyno` chứa các môi trường Python và mô hình đã tải, có thể dùng chung giữa các phiên bản.

## Kết quả thực đo

Chrome 159.0.8154.112 trên Linux, giới hạn 4 CPU và 32 GiB RAM, backend đã nạp sẵn. Chrome dùng hồ sơ tạm, mở tiện ích thật và phát WebM/Opus thời gian thực qua Media Source Extensions trên trang thử cục bộ. Không tính tải mô hình hoặc khởi động Python vào độ trễ câu đầu. Bài đọc trước kiểm tra video chạy hết, không có lệnh tạm dừng, tua, đổi tốc độ hay thu tab. Đã thử mở [video người dùng gửi](https://www.youtube.com/watch?v=bGSIxgnNITk) bằng Chrome, nhưng Cloud báo `ERR_TUNNEL_CONNECTION_FAILED` ngay khi tải trang. Không có số đo hay kết luận về nhạc của video đó.

**Tác động của nhạc**. Từ hai bản thu người thật của Nexdata, tạo bản đối chứng bằng cách thêm nhạc không lời tổng hợp có mức RMS thấp hơn giọng 3 dB tính trên cả tệp. Cả hai bản dùng cùng nhịp phát. Bản trộn có thêm một lượt mã hóa Opus. Tính số ký tự chèn, thiếu hoặc sai so với bản chép tay sau khi chuẩn hóa NFKC và bỏ khoảng trắng, dấu câu. Số nhỏ hơn tốt hơn. Chỉ số này đo nhận dạng tiếng Nhật, không đo bản dịch tiếng Việt.

| Bản thu | Không có nhạc thêm, không lọc | Thêm nhạc, không lọc | Thêm nhạc, lọc mạnh thử nghiệm | Thêm nhạc, lọc bản phát hành |
| --- | ---: | ---: | ---: | ---: |
| Du lịch | 39/142 | 48/142 | 61/142 | 53/142 |
| Điện thoại | 23/133 | 43/133 | 59/133 | 34/133 |
| Tổng | 62/275 | 91/275 | 120/275 | 87/275 |

| Tệp | Không lọc, câu đầu | Có lọc, câu đầu | Dòng đúng hạn không lọc | Dòng đúng hạn có lọc |
| --- | ---: | ---: | ---: | ---: |
| Du lịch | 234 ms | 515 ms | 8/8 | 8/8 |
| Điện thoại | 217 ms | 689 ms | 13/13 | 14/14 |
| Du lịch thêm nhạc | 1.234 ms | 295 ms | 3/5 | 8/8 |
| Điện thoại thêm nhạc | 1.178 ms | 1.145 ms | 5/6 | 13/14 |

Mốc giọng đầu ở 174 ms và 0 ms trên bản gốc, dùng lại cho bản trộn. Đo lúc chữ Việt xuất hiện theo đồng hồ video. Dòng đúng hạn phải hiện trước khi hết câu và trong vòng dưới một giây sau mốc bắt đầu dòng. Bộ lọc thay đổi điểm ngắt nên số dòng giữa hai chế độ có thể khác. Chẳng hạn một lượt nói dài có thể thành ba dòng. Lọc mạnh đã bị loại. Phát lại riêng bài điện thoại có nhạc và bật lọc cho kết quả 1.097 ms, cùng 14 dòng tiếng Nhật như lần đo 1.145 ms. Câu nói về giờ ăn vẫn bị nhận thành ngày tháng. Tổng lỗi ký tự sau lọc giảm từ 91 còn 87, nhưng riêng bài du lịch tăng từ 48 lên 53. Vì vậy bộ lọc cần được bật theo từng nguồn. Giọng nói chồng nhau, nhạc có lời và âm thanh bị nén nặng chưa có bảo đảm.

**Thu tab thật**. Phát chính bản du lịch có nhạc dưới dạng Blob trên Chrome, không có phụ đề hay dữ liệu đọc trước. Lần thử lọc sau khi cắt câu cho chữ Việt lúc 5,37 giây của video. Khi lọc trước khi tìm khoảng ngắt, cụm “Vậy thì, từ trước đến nay…” hiện ở 3,31 giây, lần chạy lại ở 2,86 giây. Điểm cắt câu thay đổi khi chuyển cách lọc. Đây là thời điểm trên trình phát, có tính thời gian chờ người nói. Không đạt dưới một giây ở chế độ thu tab.

**Hội thoại tổng hợp hai giọng**. Đối chiếu thủ công theo lượt nói Kiki JLPT, chấp nhận cách diễn đạt khác giữ ý chính. Một lượt có thể gồm nhiều dòng. Hai bài đầu đã dùng để sửa mã nên chỉ là kiểm tra hồi quy. Hai bài sau không dùng để điều chỉnh quy tắc trong bản này.

| Bài | Bản 2.2.4 chạy trong Chrome | 2.3.0 Local không lọc | Dòng đúng hạn | Lượt giữ ý chính |
| --- | ---: | ---: | ---: | --- |
| Căn hộ | 1.722 ms | 490 ms | 21/21 | 1, 2, 3, 5–10 |
| Cửa hàng quần áo | 2.572 ms | 206 ms | 16/16 | 1, 4, 5, 6, 7, 8, 9 |
| Sinh nhật | Chưa đối chiếu | 57 ms | 10/10 | 1, 3–7 |
| Dọn dẹp | Chưa đối chiếu | 5 ms | 9/9 | 1, 2, 3, 5 |

Ở hai bài kiểm tra sau, 10/14 lượt giữ ý chính. Các số nhỏ như 5 ms phản ánh việc đồng bộ với câu đã dịch sẵn. Đây là một lượt đo cho mỗi bài. Kết quả thay đổi theo CPU, tốc độ đệm, độ dài câu và trạng thái mô hình. Trong lúc kiểm thử có lần dùng chung máy với các tác vụ kiểm thử khác.

- Đã giữ đúng “ngày 10 tháng trước”, “chân váy màu đỏ” và phân biệt đội mũ với mặc áo. Tách được hai lượt chào hỏi liền nhau. Quy tắc chỉ áp dụng khi nhận ra cả câu.
- Còn lỗi “một tháng” thành “tháng Một”, “xem quần áo” thành “mặc quần áo”, “còn bạn?” thành “bạn là gì?”. Ở bài dọn dẹp, máy nghe sai từ chỉ cánh cửa. Không nên dựa vào phụ đề để học các câu mơ hồ khi chưa đối chiếu âm thanh.

## Xử lý và quyền riêng tư

- Chỉ khi chọn ZYNO Local, tiện ích gửi bản sao PCM 16 kHz mono và câu cần dịch tới địa chỉ cố định `127.0.0.1:17863`. Dịch vụ hỗ trợ Nhật → Việt, không lưu âm thanh hoặc hội thoại vào nhật ký, không tự chuyển sang API dịch trên mạng. Tùy chọn dùng phụ đề do YouTube tự dịch là luồng riêng, có thể tắt trong popup.
- Dịch vụ kiểm tra Host, Origin tiện ích Chrome và tiêu đề riêng. Đây không phải xác thực bí mật với các tiến trình trên cùng máy hoặc tiện ích Chrome khác. Không mở cổng ra LAN. Mỗi gói PCM tối đa 12 giây. Mô hình không được tải thêm trong lúc xử lý.
- SenseVoice nghe trên CPU. Khi có nhạc, GTCRN lọc bản sao trước bước dò tiếng nói. Mức năng lượng tính trên phần đã lọc, còn nhận dạng dùng 80% gốc và 20% đã lọc để giữ phụ âm. Gói đọc trước tối đa 4 giây, lặp lại 200 ms làm ngữ cảnh rồi bỏ phần lặp. Thu tab gom khoảng 160 ms mỗi lần, giới hạn hàng đợi để tránh trễ tăng dần.
- Khi có mốc CTC tin cậy, tiện ích tách lượt chào và câu lịch sự sau khoảng ngừng. Các mẫu câu quen thuộc được dịch trong tiện ích. Câu còn lại dùng M2M100 lượng tử hóa trên CPU. Tệp tải từ [models-v1](https://github.com/baijunjie/realtime-translator/releases/tag/models-v1) và [bộ lọc sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx/releases/tag/speech-enhancement-models). Xem `backend/models.py` để kiểm tra tên tệp, nguồn và mã SHA-256.

## Tái hiện

Đã qua 102 kiểm thử JavaScript, 7 kiểm thử Python và 7 kịch bản hồi quy Chrome. Trong kịch bản giả lập nguồn YouTube, cài đặt mặc định của Chrome từng ghi đè lựa chọn tắt tự bật của bài kiểm thử, gây mở hai phiên. Sau khi đồng bộ bước khởi tạo, bài này qua 10 lượt liên tiếp.

Chạy trong thư mục dự án. Sử dụng Python trong môi trường đã cài thư viện ở `backend/requirements.txt`, Node có `playwright-core`, Chrome và FFmpeg. Thử giao thức với mô hình giả trước, sau đó chạy Chrome với dịch vụ thật đang mở.

```bash
node --test tests/*.test.cjs
python backend/test_local.py
export CHROMIUM=/duong/dan/toi/chrome
node tests/local_models.chrome.cjs
node tests/caption_start.chrome.cjs
```

Theo [báo cáo thử trình duyệt](live-audio.md), chuẩn bị `talk.webm` và `telephone.webm` từ các đoạn Nexdata, đặt `work` là thư mục chứa hai tệp. Bộ trộn từ chối ghi đè tệp có sẵn.

```bash
python tests/mix_backing.py "$work/talk.webm" "$work/talk-mix.webm" --snr 3
python tests/mix_backing.py "$work/telephone.webm" "$work/phone-mix.webm" --snr 3
for mode in native-ja native-clean; do
  FIRST_ONSETS_MS=174,0,174,0 REPORT="$work/$mode.json" \
    node tests/youtube_autoplay.chrome.cjs "$mode" "$work/talk-mix.webm" \
      "$work/phone-mix.webm" "$work/talk.webm" "$work/telephone.webm"
  python tests/score_live.py "$work/$mode.json" "$work"/talk/{6..10}.txt
  python tests/score_live.py "$work/$mode.json.1.json" "$work"/telephone/{5,11,16,17,19}.txt
done
node tests/native_capture.chrome.cjs native-clean "$work/talk-mix.webm"
```

Dữ liệu [Kiki JLPT set-02](https://github.com/abdatta/kiki-jlpt/tree/d5614e1b70c57d9ea008f09bd7d6b7ea52598625/curated/audio/set-02) dùng tên bên dưới, cùng bước chuyển WAV sang WebM như trong báo cáo 2.2.4, với `-cluster_time_limit 1000`. Mốc giọng được lấy trên WAV gốc bằng `silencedetect=n=-40dB:d=0.06`. Dùng thêm `MAX_FIRST_LAG_MS=1000` khi cần kiểm tra điều kiện đạt cho từng tệp.

```bash
FIRST_ONSETS_MS=279,242,323,294 REPORT="$work/kiki.json" \
  node tests/youtube_autoplay.chrome.cjs native-ja \
  "$work"/set-02-20260713T013707Z-egqgu4-convo-{07,16}.webm \
  "$work"/set-02-20260525T213201Z-fztc4b-convo-{11,16}.webm

# Thử trang thật khi mạng cho phép YouTube
node tests/youtube_autoplay.chrome.cjs native-clean 'https://www.youtube.com/watch?v=bGSIxgnNITk'
```

**Kiểm tra thủ công**. Chạy cùng video hai lần với hai chế độ. Tắt tùy chọn phụ đề Việt tự dịch của YouTube nếu muốn so sánh riêng bộ dịch local. Nếu có phụ đề Nhật gốc, kiểm tra xem đang dùng phụ đề hay nhận dạng âm thanh trước khi quy kết lỗi cho bộ lọc. Tua, đổi video, dừng và bật lại. Xác nhận không hiện lại câu cũ và không đổi âm lượng, tốc độ hoặc trạng thái phát. Dừng backend và mở popup để kiểm tra thông báo mất kết nối. Khởi động lại rồi bật một phiên mới. Các tệp `REPORT` chứa nội dung hội thoại, chỉ lưu tại nơi phù hợp.
