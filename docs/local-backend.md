# ZYNO Local 2.3.1 · nghe tiếng Nhật và dịch sang tiếng Việt

**Nâng cấp từ 2.3.0**. Tắt tiến trình cũ, chạy lại lệnh cài bên dưới một lần rồi tải lại cả tiện ích và tab video. Trình cài dùng lại mô hình hợp lệ và tải thêm gói CED Tiny khoảng 28 MB từ GitHub. Giữ nguyên phiên bản Python và kích cỡ bộ dịch đã chọn. Cấu hình ZYNO Local mặc định trước đây nay tự nhận diện nhạc. Cấu hình lọc thủ công vẫn luôn lọc. Người chỉ dùng Chrome không cần cài thêm gì.

## Chọn chế độ

- **Tự lọc nhạc**. Khuyến nghị khi xem nhiều nguồn. Dòng trạng thái chuyển sang **Lọc nền** khi bộ lọc được bật. Nếu đã có phụ đề gốc, tiện ích ưu tiên mốc thời gian của phụ đề.

- **Video có lời thoại rõ**. Có thể chọn **Không lọc** nếu muốn bỏ qua cả bước phát hiện nhạc. Khi có phụ đề kèm mốc thời gian, tiện ích vẫn ưu tiên chúng. Trình phát tương thích còn có thể cho tiện ích đọc phần âm thanh đã nạp trước.
- **Nhạc nền liên tục làm dính câu**. Nếu máy không phát hiện nhạc, thử **Luôn lọc nhạc**. So sánh cùng một đoạn 20–30 giây với bản không lọc, chú ý âm cuối, số đếm và tên riêng. Bộ lọc có thể làm mất giọng nhỏ. Âm thanh bạn nghe giữ nguyên.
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
4. Dừng phiên phụ đề nếu đang chạy. Trong **Phụ đề âm thanh → Trong trình duyệt → Mô hình**, chọn **ZYNO Local · Tự lọc nhạc · Nhật → Việt**. Kiểm tra có chữ **sẵn sàng** và bật **Dịch**.
5. Bật **Tự chọn phụ đề và quét nền trên YouTube** và **Tự bật khi mở video YouTube**. Mở video mới. Không cần bấm quét hoặc tạm dừng. Với trang chỉ thu được âm thanh tab, mở tab đó và bấm **Alt+L**. Kiểm tra quyền thu tab khi Chrome yêu cầu.

Mặc định dùng M2M100 1.2B, tổng tệp mô hình khoảng 1,77 GB, chưa tính thư viện Python và RAM khi chạy. Máy ít RAM có thể thêm `--size 418M` vào lệnh cài và mọi lần khởi động, tổng khoảng 0,89 GB. Kết quả bên dưới dùng 1.2B. Có thể đặt `--threads 2` (mặc định) hoặc 1–8 theo CPU. Khi cần gỡ, dừng tiến trình trước. Thư mục `~/.zyno` chứa các môi trường Python và mô hình đã tải, có thể dùng chung giữa các phiên bản.

## Kết quả 2.3.1

**Giới hạn của phép thử**. Chrome 159 chạy tiện ích thật, mô hình CPU 1.2B đã nạp và video WebM phát theo thời gian thực trên trang MSE thử nghiệm. Đã mở trực tiếp [bGSIxgnNITk](https://www.youtube.com/watch?v=bGSIxgnNITk) bằng Chrome với bản 2.3.1. Cloud từ chối kết nối trước khi tải trang, proxy trả 403, Chrome báo `ERR_TUNNEL_CONNECTION_FAILED`. Chưa xác nhận được chất lượng, tiếng nền hoặc mốc lời đầu trên video đó.

**Thay đổi chính**. Chế độ `native-ja` dùng [CED Tiny INT8](https://github.com/k2-fsa/sherpa-onnx/releases/tag/audio-tagging-models) chạy trong backend trên CPU. Điểm lớp Music của AudioSet được tính từ tối đa 2 giây gần nhất. Khi có ít nhất 0,9 giây dữ liệu, bật lọc từ 0,25 ở cửa sổ ngắn hơn 1,4 giây và 0,20 ở cửa sổ dài hơn. Tắt khi điểm xuống dưới 0,10. Đây là ngưỡng thực nghiệm. Nếu không lọc, giữ nguyên mẫu gốc và mức dò giọng. Đọc trước xử lý tối đa 2 giây trong mỗi gói đầu và 4 giây sau đó. Khi thu tab, cập nhật quyết định khoảng 0,8 giây một lần. Không tích lũy lịch sử qua lần đổi phiên. `native-clean` luôn lọc và `native-raw` không lọc.

- Bộ nghe đối chiếu lại câu có biểu thức chỉ buổi trong ngày nhưng đơn vị bất thường. Chỉ áp dụng cho đoạn tối đa ba giây. Hai bản sao chạy ở 96% và 104% tốc độ phải thống nhất về cả câu và giữ nguyên lời xung quanh số. Mốc thời gian được đổi lại theo bản gốc. Không đổi tốc độ video. Hai lần vẫn có thể cùng sai.
- Trước khi phát một câu ngắn, nếu còn đủ thời gian, bộ nghe có thể đối chiếu thêm âm thanh của câu kế bên. Các quy tắc về từ đồng âm dựa vào những câu vừa nghe được. Chỉ sửa khi khớp cả mẫu câu. Ví dụ, sau câu hỏi về mở cửa, `空いています` có thể được sửa thành `開いています`. Với câu hỏi về lịch rảnh, giữ nguyên. Đây là suy luận từ ngữ cảnh, không phải bản chép tay.
- Đã bổ sung cách dịch câu hỏi vị trí, vật đựng, quần áo, tuổi, ngày tháng và lời chào. Không tải dữ liệu mô hình từ internet trong lúc nghe. Nhận diện nhạc và dịch dùng cùng địa chỉ loopback như 2.3.0.

### Giọng người thật và nhạc nền

Cùng hai bản Nexdata và nhạc thử +3 dB như phần đối chiếu. Trên Chrome, chạy lần lượt giọng gốc, giọng có nhạc và giọng gốc, chia cửa sổ hai giây không chồng lấn. Bộ lọc bật ở 27/27 cửa sổ có nhạc, tắt ở 54/54 cửa sổ giọng gốc. Các cửa sổ giọng gốc được phát hai lần. Chưa đo nhạc có lời hoặc tất cả mức âm lượng.

| Đoạn đọc trước | Trễ dòng Việt đầu | Dòng đúng hạn | Lỗi ký tự tiếng Nhật |
| --- | ---: | ---: | ---: |
| Điện thoại, có nhạc | 595 ms | 14/14 | 32/133 |
| Du lịch, có nhạc | 663 ms | 8/8 | 54/142 |
| Điện thoại, giọng gốc | 393 ms | 13/13 | 23/133 |
| Du lịch, giọng gốc | 274 ms | 8/8 | 39/142 |

Lượt cuối trên bản phát hành cho dòng đầu sau 727 ms ở bài điện thoại và 662 ms ở bài du lịch, vẫn 22/22 dòng đúng hạn. Khi có nhạc, còn 86 lỗi trên 275 ký tự so với 87 khi luôn lọc ở 2.3.0 và 91 khi không lọc. Bài điện thoại giữ đúng “khoảng 10 giờ sáng” ngay từ dòng đầu, nhưng câu sau về ăn sáng vẫn sai. Riêng bài du lịch có nhiều lỗi hơn khi không lọc. Số dòng kịp hạn không biểu thị số câu dịch đúng. Thu tab thật với cùng bản du lịch có nhạc cho dòng đầu ở giây 2,40 của trình phát, sai một phần ý. Mục tiêu một giây chưa đạt cho thu tab.

### Kiểm tra nghĩa và độ trễ đầu câu

Chấm thủ công từng lượt nói theo thứ tự văn bản gốc Kiki JLPT. Yêu cầu đúng các ý chính, động từ, người và con số. Một lượt có thể chia nhiều dòng. Trễ đo từ mốc giọng đầu trên WAV đến khi dòng Việt đầu xuất hiện theo đồng hồ video. Dòng đó có thể chỉ là lời gọi tên, ví dụ “Taro ơi”. Các con số không đo thời gian dịch xong toàn bộ lượt nói hoặc nạp mô hình.

| Nhóm | Đánh giá | Kết quả |
| --- | --- | --- |
| Sinh nhật và dọn dẹp của 2.3.0 | Hai bài dùng để sửa mã | Từ 10/14 lên 14/14, một lượt đo cho câu đầu 385 và 192 ms |
| Nhà vệ sinh, chìa khóa, chọn quần áo, căn hộ cũ | Đã dùng để sửa mã | Các mốc đầu sau sửa 393, 231, 108 và 372 ms. Còn nhầm “năm kia” và thêm đại từ không có trong lời gốc |
| Thăm nhà, tuổi, buổi tối, nghỉ hè | Lượt đầu trước khi xem lỗi | 19/29 lượt giữ ý. Độ trễ đầu 1.279, 180, 777 và 1.796 ms |
| Ba hội thoại mới cuối cùng | Chấm trước khi dùng lỗi để sửa mã | 13/22 lượt giữ ý. Kết quả chi tiết bên dưới |

| Bài cuối | Lượt giữ ý ban đầu | Lần đầu | Phát lại riêng | Sau khi sửa thêm |
| --- | --- | ---: | ---: | ---: |
| Trong phòng | 1–7 | 116 ms | 241 ms | 7/7, dùng kết quả phát lại |
| Sinh nhật tháng này | 3, 5, 6 | 1.208 ms | 1.003 ms | 5/6, 172 ms |
| Sáng mùa đông | 1, 8, 9 | 418 ms | 558 ms | 4/9, 575 ms |

Hai bài cuối đã dùng để sửa cách hiểu ngày trong tháng và động từ đội mũ. Khi tính cả bài trong phòng, 16/22 là **điểm hồi quy sau sửa**, không dùng để ước tính độ chính xác trên video mới. Lời mời đến nhà, câu trả lời về việc mặc áo và một số câu có nhiều người nói liền nhau còn sai. Trên những bài đã xem lỗi, độ trễ có thể giảm do khớp mẫu câu. Hội thoại tự do cần M2M100 có thể mất hơn một giây. Một số lượt đo có bài kiểm thử khác chạy cùng trên máy. Không suy ra độ trễ tối đa từ một lượt chạy.

## Kết quả phiên bản 2.3.0 để đối chiếu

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

## Tái hiện với bản hiện tại

Đã qua 112 kiểm thử JavaScript, 11 kiểm thử Python và 7 kịch bản hồi quy Chrome. Trong kịch bản giả lập nguồn YouTube, cài đặt mặc định của Chrome từng ghi đè lựa chọn tắt tự bật của bài kiểm thử, gây mở hai phiên. Sau khi đồng bộ bước khởi tạo, bài này qua 10 lượt liên tiếp.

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
for mode in native-raw native-clean native-ja; do
  FIRST_ONSETS_MS=174,0,174,0 REPORT="$work/$mode.json" \
    node tests/youtube_autoplay.chrome.cjs "$mode" "$work/talk-mix.webm" \
      "$work/phone-mix.webm" "$work/talk.webm" "$work/telephone.webm"
  python tests/score_live.py "$work/$mode.json" "$work"/talk/{6..10}.txt
  python tests/score_live.py "$work/$mode.json.1.json" "$work"/telephone/{5,11,16,17,19}.txt
done
node tests/music_switch.chrome.cjs "$work/talk.webm" "$work/talk-mix.webm"
node tests/music_switch.chrome.cjs "$work/telephone.webm" "$work/phone-mix.webm"
node tests/native_capture.chrome.cjs native-ja "$work/talk-mix.webm"
```

Dữ liệu [Kiki JLPT set-02](https://github.com/abdatta/kiki-jlpt/tree/d5614e1b70c57d9ea008f09bd7d6b7ea52598625/curated/audio/set-02) dùng tên bên dưới, cùng bước chuyển WAV sang WebM như trong báo cáo 2.2.4, với `-cluster_time_limit 1000`. Mốc giọng được lấy trên WAV gốc bằng `silencedetect=n=-40dB:d=0.06`. Dùng thêm `MAX_FIRST_LAG_MS=1000` khi cần kiểm tra điều kiện đạt cho từng tệp.

```bash
FIRST_ONSETS_MS=279,242,323,294 REPORT="$work/kiki.json" \
  node tests/youtube_autoplay.chrome.cjs native-ja \
  "$work"/set-02-20260713T013707Z-egqgu4-convo-{07,16}.webm \
  "$work"/set-02-20260525T213201Z-fztc4b-convo-{11,16}.webm

# Bài hồi quy 10/14 ban đầu, sau đó ba bài đánh giá cuối
FIRST_ONSETS_MS=323,294 REPORT="$work/original.json" \
  node tests/youtube_autoplay.chrome.cjs native-ja \
  "$work"/set-02-20260525T213201Z-fztc4b-convo-{11,16}.webm
FIRST_ONSETS_MS=256,240,259 REPORT="$work/new.json" \
  node tests/youtube_autoplay.chrome.cjs native-ja \
  "$work"/set-02-20260525T213201Z-fztc4b-convo-03.webm \
  "$work"/set-02-20260630T085023Z-evotis-convo-06.webm \
  "$work"/set-02-20260713T013707Z-egqgu4-convo-15.webm

# Bốn cuộc hội thoại thăm nhà, tuổi, buổi tối, nghỉ hè
FIRST_ONSETS_MS=276,280,707,109 REPORT="$work/visits.json" \
  node tests/youtube_autoplay.chrome.cjs native-ja \
  "$work"/set-02-20260525T213201Z-fztc4b-convo-{17,25}.webm \
  "$work"/set-02-20260525T211348Z-lrfn89-convo-05.webm \
  "$work"/set-02-20260710T045109Z-zj93kc-convo-07.webm

FIRST_ONSETS_MS=270,290,282,300 REPORT="$work/places.json" \
  node tests/youtube_autoplay.chrome.cjs native-ja \
  "$work"/set-02-20260525T213201Z-fztc4b-convo-07.webm \
  "$work"/set-02-20260630T231846Z-aqkary-convo-14.webm \
  "$work"/set-02-20260710T045109Z-zj93kc-convo-{03,13}.webm

# Thử trang thật khi mạng cho phép YouTube
node tests/youtube_autoplay.chrome.cjs native-ja 'https://www.youtube.com/watch?v=bGSIxgnNITk'
```

**Kiểm tra thủ công**. Chạy cùng video hai lần với hai chế độ. Tắt tùy chọn phụ đề Việt tự dịch của YouTube nếu muốn so sánh riêng bộ dịch local. Nếu có phụ đề Nhật gốc, kiểm tra xem đang dùng phụ đề hay nhận dạng âm thanh trước khi quy kết lỗi cho bộ lọc. Tua, đổi video, dừng và bật lại. Xác nhận không hiện lại câu cũ và không đổi âm lượng, tốc độ hoặc trạng thái phát. Dừng backend và mở popup để kiểm tra thông báo mất kết nối. Khởi động lại rồi bật một phiên mới. Các tệp `REPORT` chứa nội dung hội thoại, chỉ lưu tại nơi phù hợp.
