# Nghe và dịch Nhật ⇄ Việt ngay trong trình duyệt

## Kết luận

**Hội thoại tự do chưa đạt yêu cầu.** Trên Google Chrome 159, chế độ SenseVoice và Mẫu câu dịch đúng 27/27 câu tiếng Nhật tổng hợp thuộc phạm vi đã hỗ trợ. Trung vị là **648 ms**, phân vị 95 là **918 ms**, lâu nhất **919 ms** từ lúc dứt lời đến lúc bản dịch đầy đủ hiện trong DOM. Đây là hai bộ bài tập dùng để phát triển tính năng. Các mẫu và bản dịch kỳ vọng do người phát triển đặt ra, chưa được thẩm định độc lập.

**Tự bật trên YouTube** đã chạy trong Chrome với trang phát thử và dữ liệu âm thanh thật. Khi SenseVoice đã nạp, sáu câu bài tập có bản dịch ngay từ đầu câu. Mở thẳng liên kết bằng hồ sơ mới bị thiếu câu đầu. Xem [kết quả theo định dạng và cách thử lại](#tự-bật-trên-youtube).

Khi thu âm tab trực tiếp với đoạn hội thoại thật liên tục, chế độ dịch tự động chỉ dịch được **1/11 đoạn âm thanh**. Có lời gốc nhanh vẫn chưa đủ để học trọn câu. Thiếu mô hình dịch tự do, lỗi nhận dạng và ngắt sai vị trí đều ảnh hưởng đến kết quả. Chưa thể cam kết ngưỡng một giây cho hội thoại Nhật → Việt hay chiều Việt → Nhật.

## Cách sử dụng

1. Khi đã dừng phụ đề, mở **Phụ đề âm thanh → Trong trình duyệt → Nhập hoặc xóa gói nghe ngoại tuyến**. Chọn SenseVoice, tải bản phát hành của k2-fsa theo liên kết trong trang rồi giải nén .tar.bz2. Chọn cùng lúc hai tệp `model.int8.onnx` và `tokens.txt`. Chờ báo đã lưu. Chrome kiểm tra SHA-256 trước khi ghi và trước mỗi lần nạp. Gói chiếm khoảng 240 MB sau khi giải nén. Xóa bộ nhớ đệm hoặc đổi hồ sơ có thể cần nhập lại.
2. Trên tab video chọn **SenseVoice · Chỉ tiếng Nhật · CPU**. Để luyện mẫu câu không cần tải thêm bộ dịch, chọn **Mẫu câu Nhật → Việt**. Với hội thoại tự do chọn **Trên máy · Tự động** và tải gói Chrome nếu được hỗ trợ. Nếu thiếu gói, M2M100 có thể tải khoảng 640 MB. Tùy chọn nạp trước cho phép bắt đầu khi video còn dừng.
3. Trên YouTube, bật **Dịch**, **Tự chọn phụ đề và quét nền trên YouTube** và **Tự bật khi mở video YouTube**. Mở video ở tab đang xem và để video phát. Khi thử thu âm trực tiếp, tắt tự chọn phụ đề rồi bấm **Alt+L**.
4. Để đổi chiều, dừng nghe rồi chọn Whisper và chế độ dịch tự động. Có thể nhập Tiny nhanh hoặc Base nhanh từ trang quản lý gói nếu trình duyệt không truy cập được Hugging Face. Gói nghe chỉ chuyển âm thanh thành chữ.

**Phạm vi dịch tại chỗ.** Các câu chào, yêu cầu, thời gian, vị trí, mua bán, một số động từ, tính từ và dạng phủ định được nhận theo cả câu. Ví dụ, 昨日は新聞を読みませんでした cho “Hôm qua đã không đọc báo.” Các mẫu có phạm vi từ vựng hữu hạn và có thể thiếu ngữ cảnh về chủ ngữ, sắc thái hoặc thời. Khi không có bộ dịch, từ đơn viết bằng kanji hoặc katakana chỉ được tra nếu khớp đúng một danh từ có một nghĩa ngắn. Các câu ngoài phạm vi vẫn hiện tiếng Nhật để tra từ. Chế độ Mẫu câu không khởi tạo Chrome Translator hay M2M100 và không tự chuyển sang dịch trực tuyến.

## Thử trên Google Chrome với tiện ích MV3

Dùng Chrome 159.0.8154.112 trên Linux, hạn mức 4 CPU, hồ sơ trống cho mỗi lần chạy. Bộ thử nạp tiện ích, nhập gói qua giao diện, kích hoạt quyền trên tab bằng lệnh CDP Extensions.triggerAction rồi gọi hàm bắt đầu trong service worker. Phát tệp cục bộ qua Web Audio ở tốc độ gốc. Đã xác minh trạng thái tabCapture thực sự hoạt động. Âm thanh qua offscreen, AudioWorklet, worker, ONNX Runtime WASM, luồng thông điệp Chrome rồi đến khung phụ đề. Không thay kết quả nhận dạng hay bản dịch trong phép đo này. Không dùng micro, máy chủ nhận dạng, phụ đề sẵn hoặc đọc trước video.

### Lỗi thu âm và cách khắc phục

- Chế độ tự bật trên YouTube không gọi `chrome.tabCapture` hay `getUserMedia`. Nút bật thủ công cũng kiểm tra nguồn đã nạp trước khi xin luồng thu tab. Nếu cần thu âm, service worker đợi trang offscreen sẵn sàng, xin mã rồi sử dụng ngay một lần. Khi có lỗi khởi động, kiểm tra lại nguồn video và thử lại một lần bằng mã mới sau 250 ms. Các thao tác chuyển phiên chạy lần lượt để tránh hai phiên giành cùng một luồng.
- `tests/caption_start.chrome.cjs` dùng trang popup của tiện ích trong hồ sơ tạm. Trang phát thử có quảng cáo trước video, sau đó cho sẵn phụ đề Nhật. Xác nhận bản dịch tự hiện, nút tắt có hiệu lực, bật lại không thu tab, chuyển video bằng `pushState` và tắt tùy chọn. Bước cuối giả lập đúng một lần lỗi khi xin mã luồng trên trang không có dữ liệu đọc trước, sau đó xác minh Chrome mở được luồng thật và dừng hẳn. Bài thử lỗi kéo dài xác nhận chỉ xin mã hai lần, có hướng dẫn bằng tiếng Việt và nút bật vẫn dùng được. Chưa xác định nguyên nhân trên máy người dùng.

- Chrome báo `Error starting tab capture`, nhật ký có `STREAM_NOT_FOUND_IN_REGISTRY`. Đổi thứ tự tạo tài liệu offscreen chưa giải quyết được lỗi. Bỏ riêng `cross_origin_opener_policy` khỏi manifest giúp Chrome 159 dùng được mã luồng do service worker cấp. Giữ nguyên COEP, CSP và quyền. Đổi lại, trong hồ sơ này `crossOriginIsolated` là false và mỗi worker WASM dùng một luồng. Chưa xác minh hành vi này ở mọi phiên bản Chrome.
- Khi chạy headless, cờ mặc định `--mute-audio` làm âm thanh thu được là số 0. Bộ đo bỏ cờ này nên máy có loa có thể phát ra tiếng.
- SenseVoiceSmall INT8 dùng 80 dải log-mel, cửa sổ Hamming 25 ms, bước 10 ms, ghép 7 khung mỗi 60 ms rồi giải mã CTC. Giảm ngưỡng duy trì tiếng nói xuống 23% ngưỡng khởi phát để giữ các âm cuối nhỏ. Khoảng chờ thông thường là 220 ms, tăng lên 360 hoặc 540 ms cho lời mở đầu ngắn. Đoạn nói dài có thể kết thúc ở chỗ âm lượng thấp, giới hạn mặc định 3,8 giây. Khi không có khoảng nghỉ vẫn có thể ngắt giữa từ.
- Thời gian trên khung tính từ khung có tiếng cuối do bộ phát hiện ghi nhận. Với mỗi tệp bài tập ngắn, phép đo độc lập dùng mẫu cuối có biên độ tuyệt đối từ 0,012 trong âm thanh nguồn và thời gian cập nhật DOM theo đồng hồ AudioContext. Bỏ qua phần dịch tạm. Không tính thời gian tải gói, khởi tạo, thời gian kể từ khi bắt đầu nói, độ trễ loa hoặc thời gian vẽ khung hình kế tiếp.

### Kết quả bài tập ngắn

| Bộ thử | Đúng cả lời gốc và bản dịch | Trung vị | P95 | Khoảng trễ |
| --- | ---: | ---: | ---: | ---: |
| 15 câu cơ bản, Mẫu câu | 15/15 | 648 ms | 919 ms | 569–919 ms |
| 12 câu sinh hoạt, Mẫu câu | 12/12 | 648,5 ms | 766 ms | 592–766 ms |
| 12 câu sinh hoạt phát lại, Tự động | 12/12 | 654 ms | 735 ms | 569–735 ms |

Phát liền hai vòng 27 tệp qua cùng một phiên Chrome, khoảng cách giữa hai tệp 400 ms. Đủ 54/54 lượt đúng cả lời gốc và bản dịch, trung vị 628,5 ms, P95 891 ms, khoảng 565–949 ms. Lượt hai có thể dùng lại bản dịch trong bộ nhớ. Đây là 27 câu khác nhau.

Đối chiếu lời gốc sau khi chuẩn hóa dấu câu và khoảng trắng. Chấp nhận biến thể chính tả ghi rõ trong tệp tham chiếu. Bản dịch tiếng Việt phải khớp hoàn toàn. Thiếu dòng, thiếu bản dịch hoặc trễ từ 1.000 ms trở lên đều làm phép thử thất bại. Lượt tự động trên dùng cùng bảng mẫu, chưa đo được hiệu năng dịch máy.

### Tự bật trên YouTube

**Luồng xử lý.** Chế độ tự bật chỉ chạy ở trang xem video `/watch?v=…` đang hiển thị, khi tiện ích, chế độ trong trình duyệt và hai tùy chọn tự động đều bật. Chế độ dịch trực tuyến và chế độ máy chủ yêu cầu người dùng tự bật. Nếu đã chọn SenseVoice, tiện ích có thể chuẩn bị mô hình đã nhập ngay lúc tải trang chủ, trang kết quả hoặc video. Sau 90 giây không sử dụng, tiện ích giải phóng mô hình chờ. Tắt khung phụ đề giữ nguyên lựa chọn đến khi đổi video trong trang hoặc tải lại. Phiên nghe thủ công trên tab khác được ưu tiên.

Tiện ích ưu tiên đường phụ đề HTML5 và bản chép lời đã mở. Nếu không có, tiện ích đọc gói hoàn chỉnh của trình phát qua MediaSource. Gói có thể được nạp trong nhiều lần hoặc nhiều gói cùng một lần. WebM/Opus dùng mốc thời gian Cluster. MP4/AAC phân mảnh dùng thang thời gian `mdhd` và mốc giải mã `tfdt`. Giới hạn từng luồng là 20 gói và 2 MiB dữ liệu đã ghép, tối đa 512 KiB mỗi gói. Tiện ích không yêu cầu phát lại, tua, thay đổi tốc độ, tải lại video hay bấm nút của YouTube. Livestream, quảng cáo, video có khóa nội dung, nguồn chưa đủ dữ liệu và các dạng luồng khác có thể không có phụ đề tự động.

Khi đọc trước bằng SenseVoice, tiện ích giữ khoảng ngập ngừng ngắn, ưu tiên tách tại khoảng nghỉ sau hai giây và giới hạn lượt nhận dạng ở 5,5 giây. Nếu một đoạn có nhiều câu, mốc token CTC sau dấu kết câu giúp tách thành các dòng theo đồng hồ media. Lời quá ngắn được giữ cùng câu kế tiếp. Mỗi bước CTC dài 60 ms, nên mốc trong câu chỉ là ước lượng.

**Phép đo không dừng video.** Google Chrome 159.0.8154.112 chạy tiện ích thật với SenseVoice CPU và dịch tự động trên máy. Playwright cấp một trang kiểm thử tại địa chỉ dạng YouTube, dùng thẻ video với luồng âm thanh MediaSource thật. Không có phụ đề, nút bấm bật, lệnh cấp quyền thu tab hay kết quả suy luận giả. Tệp đã có trên máy, dữ liệu được nạp nhanh qua nhiều lần append. Thử nghiệm này không đo băng thông YouTube. Mỗi lượt dùng hồ sơ mới và đã nhập gói nghe. Lượt có nạp trước mở trang chủ thử trong 5 giây trước khi chọn video. Không chờ mô hình sau khi mở video.

| Dữ liệu và tình huống | Số đoạn có bản dịch | Kết quả |
| --- | ---: | --- |
| Sáu câu tổng hợp, WebM, mở thẳng | 5/6 | Bỏ lỡ câu đầu. Câu thứ hai muộn 86 ms so với âm đầu, bốn câu sau lệch tối đa 10 ms. |
| Sáu câu tổng hợp, WebM, đã nạp trước | 6/6 | Khớp cả hai dòng, lệch từ −6 đến +4 ms. |
| Sáu câu tổng hợp, MP4, đã nạp trước | 6/6 | Khớp cả hai dòng, lệch từ +8 đến +32 ms. |
| Hội thoại Nexdata, WebM, đã nạp trước | 3/8 | Dòng tiếng Nhật đầu ở giây 0,473. CER 42/142 = 29,6%. |
| Hội thoại Nexdata, MP4, đã nạp trước | 3/9 | Dòng tiếng Nhật đầu ở giây 0,544. CER 38/142 = 26,8%. |

Năm lượt đều phát đến hết. Ghi nhận 0 lần thu tab và không có sự kiện dừng giữa chừng, tua, đổi âm lượng hoặc đổi tốc độ. Các mốc lệch của bài tập so với âm đầu của PCM gốc trước khi mã hóa, theo cách đo ở mục dưới. Mốc đầu tiên của hội thoại là thời điểm cập nhật DOM tính từ đầu video. Số đoạn thay đổi theo cách ngắt câu. CER chỉ đo lời gốc.

**Giới hạn.** Ba dòng có tiếng Việt là “Chuyến đi nào vui nhất?”, ‘“楽しい” có nghĩa là gì?’ và “New Zealand”. Hai câu hỏi dùng các mẫu so sánh và hỏi nghĩa từ được bổ sung trong quá trình phát triển với chính bản thu này. Tên quốc gia dùng từ điển. Không dùng kết quả này để suy ra độ chính xác dịch máy. Kiểm thử yêu cầu dịch mọi dòng thất bại ở cả hai định dạng. Chrome báo gói dịch có thể tải nhưng yêu cầu cài đặt hết thời gian. Proxy trả HTTP 403 với Hugging Face và YouTube, Chrome báo `ERR_TUNNEL_CONNECTION_FAILED` khi vào trang xem công khai. Chưa xác minh trên trình phát thật của YouTube.

### Đọc trước âm thanh

Khi có dữ liệu âm thanh phía trước vị trí phát, tiện ích nhận dạng trước rồi dịch các câu sắp đến trong phạm vi 15 giây. Khi quét, mô hình được nghe lại tối đa 280 ms trước khi âm lượng vượt ngưỡng để tránh mất phụ âm nhỏ. Mốc hiển thị được tính riêng theo lúc bắt đầu có tiếng. Tiện ích hẹn lần kiểm tra tiếp theo theo tốc độ phát và mốc chuyển câu, rồi đọc lại `video.currentTime` để tránh chạy trước video khi bị đứng hình.

**Cách thử trên Chrome 159.** Ghép các tệp 15, 16, 18, 20, 25, 26 do `tests/make_live_clips.py` tạo, thêm một giây im lặng trước câu đầu và sau mỗi tệp, mã hóa thành video MP4/AAC dài 16,098 giây. Mở dưới dạng Blob cùng nguồn, không gắn phụ đề. Nạp SenseVoice và chọn Mẫu câu Nhật → Việt. Giữ video ở giây 0, bấm **Quét nền**, chờ quét xong rồi phát ở tốc độ 1×. Dùng `MutationObserver` ghi thời gian video khi cả lời gốc và bản dịch có trong DOM. Trừ đi thời gian mẫu PCM đầu tiên của câu có biên độ tuyệt đối từ 0,012. Số âm nghĩa là chữ hiện sớm.

| Lượt | Thời gian quét khi tạm dừng | Đúng cả hai dòng | Độ lệch từng câu so với đầu lời nói (ms) |
| --- | ---: | ---: | --- |
| 1 | 2.917 ms | 6/6 | +3, −5, −2, +1, −4, −11 |
| 2 | 2.921 ms | 6/6 | +2, −5, −2, +2, +1, −11 |

Cùng video khi chỉ nghe trực tiếp, cả 6 bản dịch xuất hiện sau khi **dứt lời** 581–724 ms. Quét trước chuyển thời gian xử lý sang lúc chuẩn bị. Sai lệch trên đo theo đồng hồ video, chưa tính độ trễ loa hoặc vẽ màn hình. Kết quả chỉ áp dụng cho sáu câu tổng hợp đã có mẫu dịch, chưa xác minh trên YouTube thật, hội thoại tự do hoặc máy có tốc độ khác.

### Hội thoại thật

Dùng năm tệp 6–10 của [mẫu hội thoại qua điện thoại của Nexdata](https://github.com/Nexdata-AI/500-Hours-Japanese-Conversational-Speech-by-Mobile-Phone/tree/1db49d75e6250d00c67218f5f9cd951d307ba104), tổng cộng 23,48 giây. Người nói trao đổi về chuyến du lịch đáng nhớ. So sánh toàn bộ phần chép lời nối theo thứ tự phát với 142 ký tự tham chiếu. Tỷ lệ lỗi ký tự (CER) là số thao tác chèn, xóa, thay thế chia cho độ dài tham chiếu sau khi chuẩn hóa NFKC, bỏ khoảng trắng và dấu câu. Khác cách viết kana, kanji, chữ số hoặc nói lặp vẫn có thể bị tính là lỗi. CER chỉ đánh giá lời gốc.

| Cấu hình | Khoảng cách giữa các tệp | CER | Trung vị nhận dạng | P95 từ cuối đoạn do VAD phát hiện tới dòng hiển thị | Đoạn có bản dịch |
| --- | ---: | ---: | ---: | ---: | ---: |
| Base nhanh, trước khi thêm mẫu câu và SenseVoice | 400 ms | 73/142 = 51,4% | 633 ms | 1.159 ms | 0/23 |
| SenseVoice, Mẫu câu | 400 ms | 39/142 = 27,5% | 326 ms | 794 ms | 2/14 |
| SenseVoice, Tự động | 400 ms | 43/142 = 30,3% | 318 ms | 862 ms | 2/14 |
| SenseVoice, Tự động, phát nối tiếp | 0 ms | 41/142 = 28,9% | 378 ms | 779 ms | 1/11 |

Mỗi bộ nhận dạng tự chia đoạn nên mẫu số khác nhau. Phần lớn dòng chỉ có tiếng Nhật. **Các P95 này không phải P95 dịch hội thoại.** Ở lượt tự động cách nhau 400 ms, どこ？ hiện “Ở đâu?” sau 908 ms và ニュージーランド hiện “New Zealand” sau 743 ms. Ở lượt nối tiếp, câu hỏi bị ghép với lượt nói kế, chỉ tên quốc gia có bản dịch sau 682 ms. Chưa có bản dịch đầy đủ cho câu hỏi về chuyến đi. Không đưa tệp âm thanh của bên thứ ba vào kho mã.

### Truy cập mô hình

- Chính sách mạng hiện hành chỉ cho phép nhóm máy chủ gói phần mềm. Cả yêu cầu tới cấu hình Xenova/m2m100_418M và tệp token của csukuangfj đều bị proxy từ chối CONNECT với mã 403. Chưa có phản hồi từ máy chủ Hugging Face để kết luận về quyền tài khoản. Bản nháp môi trường có các tên miền Hugging Face, phiên chạy chưa áp dụng.
- Chrome báo `downloadable` cho cả hai chiều. Đã thử tải qua thao tác người dùng trong hồ sơ thử, chưa có gói cài sau 25 giây. Các máy chủ cập nhật của Google cũng bị giới hạn. Chưa xác minh dịch máy cho câu tự do, độ chính xác chiều Việt → Nhật hay hoạt động trên YouTube công khai.
- Sau khi mở quyền tải, cần kiểm tra lại câu ngoài mẫu, xác nhận nhà cung cấp trên màn hình thực sự là Chrome hoặc M2M100, rồi đối chiếu bản dịch độc lập. Hai lượt hội thoại tự động có yêu cầu bắt buộc bản dịch đều trả mã thoát lỗi trong lần thử này.

## Phân tích và kế hoạch thực hiện

1. Tách thời gian thu âm, chờ ngắt câu, xếp hàng, nhận diện và dịch. Trước đây số đo Whisper không bao gồm thời gian gom âm thanh và dịch.
2. Giữ đường đọc trước cho video có mốc thời gian. Với âm thanh đang phát, rút ngắn thời gian ngắt câu và giảm lượng tính toán cho mỗi câu ngắn.
3. Chuẩn bị bộ dịch song song với nhận diện. Hiện câu gốc ngay khi nhận được, sau đó cập nhật bản dịch theo đúng phiên và mã câu.
4. Đo bằng âm thanh có thể tái tạo, kiểm tra thứ tự khi tải chậm, kiểm tra câu ngoài từ điển và báo riêng phần chưa xác minh.

### Chi phí ở từng bước

| Khâu | Nguyên nhân trễ hoặc mất câu | Thay đổi |
| --- | --- | --- |
| Thu và ngắt câu | Khối 2.048 mẫu, chờ khoảng 300 ms sau tiếng nói | AudioWorklet chuyển khối 20 ms. Khoảng lặng thường còn 180 ms khi đã nghe ít nhất 450 ms và không có đoạn chờ. Giữ 300 ms cho câu ngắn hoặc khi đang có hàng chờ. |
| Nói liên tục | Chờ 2,6 giây trước khi bắt đầu xử lý | Bắt đầu với 2,4 giây, xuống 1,8 giây sau hai lần nhận diện dưới một giây và không tồn đọng. Tự tăng nếu máy chậm. Vẫn có thể ngắt giữa từ. |
| Khởi động và quá tải | Mất âm thanh trong lúc nạp hoặc trả lại tiếng cũ | Giữ tối đa một đoạn chờ. Chỉ ghép những câu gần nhau, tổng tối đa 3,4 giây ở chế độ trình duyệt. Bỏ đoạn chờ quá 2,5 giây trước khi bắt đầu suy luận. Có thể mất câu khi máy không theo kịp. |
| Whisper | Đầu vào mặc định có phần đệm tới 30 giây | Hai lựa chọn thử nghiệm dùng trọng số INT8 của sherpa-onnx, bộ trích xuất Whisper và ONNX Runtime WASM đóng gói sẵn. Căn điểm bắt đầu, thêm 4 giây đệm đặc trưng bằng 0 và giới hạn số token theo độ dài câu. Phần đệm được tạo trong bộ nhớ, không phải chờ thu thêm 4 giây. |
| Chọn ngôn ngữ | Bộ giải mã chỉ nhận tiền tố nhiều token ở vị trí đầu | Tự động chọn giữa Nhật và Việt, đặt lại trạng thái tự chú ý của bộ giải mã và dùng lại kết quả mã hóa âm thanh. |
| Dịch | Tải mô hình khi có câu đầu, chờ sinh xong toàn bộ văn bản | Khởi tạo sớm phiên Chrome đã cài. Có thể chọn nạp trước M2M100. Cụm từ độc lập được tra chính xác trong bảng câu ngắn. M2M100 gửi phần dịch tạm cách nhau ít nhất 120 ms khi có văn bản. Trên máy có ít nhất 6 luồng logic và hỗ trợ bộ nhớ chia sẻ, bộ dịch dùng hai luồng. |
| Giao diện | Câu mới hoàn tất trước câu cũ khiến lịch sử mất bản dịch | Lưu câu gốc ngay. Dấu … chỉ phần dịch tạm. Bản cuối cập nhật đúng câu trong lịch sử. Sau khi chuyển câu, bản cũ không ghi đè màn hình. Nếu bộ dịch bỏ qua câu chờ, lịch sử vẫn có bản gốc. |
| Quét trước | Chờ đến 8 giây dù đã phát hết dữ liệu đệm | Chốt phần còn lại khi cách cuối vùng đã quét 0,5 giây. Nếu video vượt vùng này 0,5 giây mà chưa có gói tiếp theo, trở lại nghe trực tiếp. Dựa trên thời gian phát nên tạm dừng không làm hết hạn. |

Tiny nhanh tải khoảng 104 MB, Base nhanh khoảng 162 MB. Tiện ích kiểm tra SHA-256 của từng tệp trước khi dùng, kể cả khi đọc từ bộ nhớ đệm. Nếu phiên bản không khớp hoặc suy luận lỗi, tiện ích thử lại trên CPU bằng Tiny hoặc Base chuẩn tương ứng. Chế độ mặc định vẫn là Tiny chuẩn với lựa chọn GPU tự động. Không bổ sung quyền vào manifest. Chế độ trình duyệt và dịch trên máy không gửi âm thanh hay nội dung câu cho máy chủ dịch. Tải trọng số lần đầu vẫn cần mạng. Các tùy chọn máy chủ Whisper và dịch trực tuyến vẫn tuân theo cấu hình riêng của người dùng.

## Đối chứng Whisper trước khi tích hợp SenseVoice và mẫu câu

Dùng Chromium 156, Node.js 24, Linux và hạn mức 4 CPU. Trình duyệt do hệ thống quản lý chặn nạp tiện ích chưa đóng gói. Bài đo chạy mã thật của AudioWorklet, xử lý tiếng nói, worker Whisper, WASM, xử lý thông điệp nền và khung phụ đề trên một trang thử nội bộ. Web Audio phát PCM vào MediaStream thay cho tabCapture. Một bộ chuyển tiếp JavaScript thay cho IPC của Chrome. Trọng số nhận diện lấy từ bản phát hành công khai của sherpa-onnx và được nạp vào bộ nhớ đệm của hồ sơ thử tạm thời. Không sử dụng micro.

**Phương pháp đo.** Mỗi tệp phát riêng sau khi nhận diện đã sẵn sàng. Độ trễ nhận diện tính từ lúc giao đoạn âm thanh cho worker đến lúc nhận lại văn bản. Chỉ số “Trễ từ cuối đoạn” tính từ khung có tiếng cuối mà bộ phát hiện ghi nhận tới khi cập nhật DOM. Với lời nói liên tục, mốc này có thể nằm giữa câu. Số đo không bao gồm độ trễ thiết bị phát, thời gian chờ từ đầu câu hay thời gian vẽ khung hình tiếp theo. Không được tính một kết quả không có bản dịch là đã dịch thành công.

| Cấu hình thử trên cùng 14 câu Nhật tổng hợp | Trung vị nhận diện | Khoảng nhận diện | Có văn bản | Có bản dịch từ điển |
| --- | ---: | ---: | ---: | ---: |
| Tiny INT8 đối chứng, 3.000 khung | 880 ms | 752–1.035 ms | 14/14 | 8/14 |
| Tiny nhanh | 289 ms | 122–952 ms | 14/14 | 7/14 |
| Base nhanh | 466 ms | 350–822 ms | 14/14 | 8/14 |

Phép đối chứng chỉ thay độ dài đệm trong cùng bộ mã hóa Tiny INT8. Mức giảm khoảng 67% chỉ áp dụng cho trung vị nhận diện của phép đo này. Chưa có số so sánh với toàn bộ phiên bản cũ, GPU hay thời gian dịch câu tùy ý. Có văn bản không đảm bảo chép đúng. Ví dụ, Tiny từng nhận nhầm 天気 thành 電気. Sau phép đo này đã bổ sung biến thể chữ số trong もう1度お願いします và xử lý chuỗi lặp thiếu dấu kết câu.

**Đặt ngưỡng thử một giây.** Đây là tiêu chí kỹ thuật đề xuất cho từng câu ngắn sau khi nạp xong. Tám tệp được chọn vì câu đúng có sẵn bản dịch trong bảng cụm từ. Bài thử thất bại nếu bất kỳ câu nào thiếu bản dịch hoặc mất hơn 1.000 ms kể từ khung tiếng cuối. Bộ câu nhỏ và giọng tổng hợp giới hạn khả năng suy rộng.

| Lượt | Có bản dịch | Kết quả |
| --- | ---: | --- |
| Tiny nhanh sau khi căn khung | 7/8 | Không đạt, nhận sai すみません |
| Base nhanh lần 1 | 8/8 | Đạt, 458–654 ms, trung vị 554,5 ms |
| Base nhanh lần 2 | 7/8 | Không đạt, nhận そうですね thành そうですで |
| Base nhanh lần 3 | 7/8 | Không đạt, gặp lại lỗi trên |

**Phát liên tục.** Lặp bốn lần tám mẫu trên, mỗi lượt cách nhau 400 ms, tổng thời gian 49,76 giây. Không đợi kết quả giữa hai câu. Base nhanh cho đủ 32 lượt văn bản, không phải chờ worker ở độ phân giải mili giây. 29 lượt có bản dịch từ điển, mất 421–887 ms từ khung tiếng cuối đến cập nhật DOM, trung vị 535 ms, phân vị 95 là 713 ms trên 29 lượt đó. Ba lượt còn lại đều nhận nhầm そうですね thành そうですで. Tính trên toàn bộ mẫu, 29/32 lượt có bản dịch trong một giây, tương đương 90,6%. Tám câu được lặp lại nên kết quả có cả lần dùng bộ nhớ đệm.

Thử giảm khoảng căn đầu vào từ 400 ms xuống 200 ms trong bản sao. Cùng chuỗi 32 lượt, ba trong bốn lượt そうですね được chép chính xác, nhưng cả bốn lượt おいしいです bị chép thành おいしいおい. Tổng số lượt dịch giảm xuống 28/32. Giữ mốc 400 ms. Phần căn này chỉ thêm mẫu 0 trước tiếng nói đã thu, không bắt người học chờ thêm 400 ms.

**Những kiểm tra khác**

- 63/63 kiểm thử Node.js đạt, không bỏ qua bài nào. Bao gồm hai tần số 44,1 và 48 kHz, hàng chờ, chuyển nguồn, dừng, đổi chiều, nạp trước, dự phòng CPU, lịch sử và gói dịch chậm. Các bài về đọc trước kiểm tra âm đầu nhỏ nằm giữa hai gói âm thanh, mốc câu trong kết quả CTC, giới hạn nguồn, gói MP4/WebM bị chia nhỏ và đồng bộ khi phát 2×, đứng hình hoặc tạm dừng. Bài kiểm tra phần dịch tạm dùng TextStreamer thật với token giả lập.
- Hai mô hình Whisper nhanh chọn đúng chiều Việt → Nhật rồi Nhật → Việt trong cùng phiên. Bài này xác minh định tuyến, chưa xác minh đúng nghĩa câu tiếng Việt. Đoạn Nhật liên tục 8,16 giây cho 5 đoạn văn bản với Base nhanh, có lỗi nhận từ và không có bản dịch. Đoạn Việt dài 3,74 giây cho 2 đoạn, có một lần chờ 221 ms và nhận diện tới 1.574 ms.
- Kiểm tra Chrome qua hồ sơ riêng đã qua các kịch bản phát liên tục, tạm dừng, chuyển tab, toàn màn hình, phụ đề theo thời gian, tra từ, lưu cài đặt mô hình và từ chối tệp thiếu hoặc sai SHA-256. Hai bài audio_scan dùng mô phỏng đầu ra mô hình và luồng thu. Biến thể YouTube dùng gói âm thanh thử từ máy.
- Câu 今日は何を食べますか từng không có bản dịch khi thiếu bộ dịch máy. Phiên bản hiện tại có thể dịch bằng mẫu câu. Không dùng câu này để nghiệm thu M2M100.

Một lượt thử riêng với 6 giây đệm đặc trưng ở Base cho trung vị 530,5 ms trên 14 câu. Đoạn dài vẫn bị nhầm từ, còn câu そうですね bị rút thành そうです. Giữ mức 4 giây và tiếp tục để người dùng tự chọn mô hình.

## Tái hiện

Chạy từ thư mục gốc dự án. Node.js 24, playwright-core 1.62.1 và Chromium đã có trong máy đo. Python chỉ dùng để tạo mẫu thử. Máy người học không cần Python, Node.js hay dịch vụ nền mới.

```bash
node --test tests/*.test.cjs
export CHROMIUM=/usr/bin/chromium
work=$(mktemp -d)
python -m venv "$work/venv"
"$work/venv/bin/python" -m pip install pyopenjtalk-plus==0.4.1.post11 numpy==2.5.5
"$work/venv/bin/python" tests/make_live_clips.py "$work/clips"
for model in tiny base; do
  name=sherpa-onnx-whisper-$model
  curl -fL "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/$name.tar.bz2" -o "$work/$name.tar.bz2"
done
(
  cd "$work" || exit 1
  sha256sum -c <<'SHA'
c46116994e539aa165266d96b325252728429c12535eb9d8b6a2b10f129e66b1  sherpa-onnx-whisper-tiny.tar.bz2
911b2083efd7c0dca2ac3b358b75222660dc09fb716d64fbfc417ba6c99ff3de  sherpa-onnx-whisper-base.tar.bz2
SHA
) || exit 1
for model in tiny base; do
  dir="$work/sherpa-onnx-whisper-$model"
  tar -xjf "$dir.tar.bz2" -C "$work" --wildcards '*int8.onnx' '*tokens.txt'
  MODEL=$model node tests/live_pcm_probe.cjs "$dir" "$work"/clips/{0..5}.pcm "$work"/clips/{7..14}.pcm
done
```

Dữ liệu thử dùng PCM mono 16 kHz, Float32 little-endian. Mẫu số 6 dài hơn 2,4 giây nên loại khỏi phép so sánh một đoạn mỗi tệp. Chế độ mặc định yêu cầu có một kết quả văn bản mỗi tệp. Đặt CONTINUOUS=1 khi cần nhiều đoạn và REQUIRE_TRANSLATION=1 để bắt buộc có bản dịch. MAX_DELAY_MS cũng bắt buộc có bản dịch. Chỉ bật ALLOW_MODEL_DOWNLOADS=1 nếu chấp nhận tải dữ liệu mô hình từ Hugging Face.

```bash
base="$work/sherpa-onnx-whisper-base"
MODEL=base MAX_DELAY_MS=1000 node tests/live_pcm_probe.cjs "$base" "$work"/clips/{0,1,3,4,9,10,11,12}.pcm
MODEL=base CONTINUOUS=1 EXPECT_LINES=32 MAX_DELAY_MS=1000 node tests/live_pcm_probe.cjs "$base" "$work/clips/dialogue.pcm"
MODEL=base ALLOW_MODEL_DOWNLOADS=1 REQUIRE_TRANSLATION=1 node tests/live_pcm_probe.cjs "$base" "$work/clips/15.pcm"
```

Để đối chứng, sao chép thư mục offscreen, background.js, utils/phrase_translation.js và hai tệp content/caption_timeline.js, content/live_caption.js sang thư mục thử riêng, giữ nguyên cấu trúc. Trong bản sao offscreen/short_whisper.js, đặt `const padded = 3000` thay cho `Math.min(3000, frames + 400)`. Chạy lại lệnh Tiny từ thư mục bản sao với đường dẫn tuyệt đối tới chương trình thử. Không thay đổi mã sản phẩm để đo đối chứng.

Mẫu nói liên tục lấy từ [thư mục phát hành sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models). Dùng test_wavs/0.wav của sherpa-onnx-moonshine-tiny-ja-quantized-2026-02-27 cho tiếng Nhật và test_wavs/0.wav, test_wavs/2.wav của sherpa-onnx-zipformer-vi-30M-int8-2026-02-09 cho tiếng Việt. Chỉ dùng tệp âm thanh của các gói mẫu này. Không đưa trọng số hoặc mẫu âm thanh vào kho mã.

```bash
ffmpeg -i "$ja_wav" -ac 1 -ar 16000 -f f32le "$work/ja.pcm"
ffmpeg -i "$vi_wav" -ac 1 -ar 16000 -f f32le "$work/vi.pcm"
ffmpeg -i "$vi_short_wav" -ac 1 -ar 16000 -f f32le "$work/vi-short.pcm"
MODEL=base CONTINUOUS=1 node tests/live_pcm_probe.cjs "$base" "$work/ja.pcm"
MODEL=base CONTINUOUS=1 DIRECTION=vi-ja node tests/live_pcm_probe.cjs "$base" "$work/vi.pcm"
MODEL=base DIRECTION=auto EXPECT_DIRECTIONS=vi-ja,ja-vi node tests/live_pcm_probe.cjs "$base" "$work/vi-short.pcm" "$work/clips/0.pcm"
```

### Đo trên Chrome thật

Tạo biến `work` và bộ tệp PCM bằng hướng dẫn phía trên. Đặt `CHROMIUM` thành đường dẫn Google Chrome có hỗ trợ hai lệnh CDP Extensions.loadUnpacked và Extensions.triggerAction. Nếu đang dùng kênh Playwright chrome thì bỏ biến này. Bài thử dùng hồ sơ tạm riêng và máy chủ loopback. Giữ cửa sổ chạy lệnh tại thư mục gốc dự án.

```bash
unset CHROMIUM
# Hoặc export CHROMIUM=/duong/dan/toi/google-chrome
node tests/local_models.chrome.cjs
node tests/caption_start.chrome.cjs
node tests/audio_scan.chrome.cjs
node tests/audio_scan.chrome.cjs --youtube
node tests/caption_layout.chrome.cjs
node tests/quick_search.chrome.cjs

name=sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17
curl -fL "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/$name.tar.bz2" -o "$work/sense.tar.bz2"
echo "7d1efa2138a65b0b488df37f8b89e3d91a60676e416f515b952358d83dfd347e  $work/sense.tar.bz2" | sha256sum -c - || exit 1
tar -xjf "$work/sense.tar.bz2" -C "$work" "$name/model.int8.onnx" "$name/tokens.txt"
sense="$work/$name"
PHRASES_ONLY=1 MODEL=sense-ja REFERENCES=tests/short_lines.json MAX_DELAY_MS=1000 \
  node tests/live_tab_probe.cjs "$sense" "$work"/clips/{0..14}.pcm > "$work/short.json"
python tests/score_live.py "$work/short.json"
PHRASES_ONLY=1 MODEL=sense-ja REFERENCES=tests/learning_lines.json MAX_DELAY_MS=1000 \
  node tests/live_tab_probe.cjs "$sense" "$work"/clips/{15..26}.pcm > "$work/learning.json"
python tests/score_live.py "$work/learning.json"

node -e 'const a=require("./tests/short_lines.json").concat(require("./tests/learning_lines.json")); console.log(JSON.stringify(a.concat(a)))' > "$work/twice.json"
PHRASES_ONLY=1 MODEL=sense-ja REFERENCES="$work/twice.json" MAX_DELAY_MS=1000 \
  node tests/live_tab_probe.cjs "$sense" "$work"/clips/{0..26}.pcm "$work"/clips/{0..26}.pcm > "$work/repeated.json"
python tests/score_live.py "$work/repeated.json"
```

Khi chạy trên mẫu thật, không đặt `MAX_DELAY_MS` vì một tệp có thể có nhiều đoạn lời nói. Đặt `REQUIRE_TRANSLATION=1` để yêu cầu tất cả các đoạn có bản dịch. Lưu cả mã thoát của lệnh Node. Trình tính CER vẫn đọc được JSON khi bài dịch trả mã lỗi. Mặc định chế độ tự động có thể tải M2M100. Đặt thêm `PHRASES_ONLY=1` để chỉ dùng mẫu câu.

```bash
mkdir -p "$work/talk"
source_url=https://raw.githubusercontent.com/Nexdata-AI/500-Hours-Japanese-Conversational-Speech-by-Mobile-Phone/1db49d75e6250d00c67218f5f9cd951d307ba104
for i in {6..10}; do
  for ext in wav txt; do
    curl -fL "$source_url/tra_301_00012_16k_$i.$ext" -o "$work/talk/$i.$ext" || exit 1
  done
done
for gap in 400 0; do
  rc=0
  GAP_MS=$gap MODEL=sense-ja REQUIRE_TRANSLATION=1 node tests/live_tab_probe.cjs \
    "$sense" "$work"/talk/{6..10}.wav > "$work/talk-$gap.json" || rc=$?
  echo "Mã thoát kiểm tra dịch $rc"
  python tests/score_live.py "$work/talk-$gap.json" "$work"/talk/{6..10}.txt
done
```

### Chạy lại phép thử tự bật

Dùng thư mục `work`, gói `sense` và năm tệp WAV đã chuẩn bị ở trên. Cần FFmpeg có libopus và AAC. Tùy chọn `REQUIRE_TRANSLATION=1` báo lỗi nếu có dòng thiếu tiếng Việt. Đặt thêm `EXPECT_LINES` hoặc `REFERENCES` với bộ bài tập có số dòng hoặc cặp câu tham chiếu đã biết, để phát hiện cả những câu không xuất hiện.

```bash
for i in {6..10}; do echo "file '$work/talk/$i.wav'"; done > "$work/talk.txt"
ffmpeg -f concat -safe 0 -i "$work/talk.txt" -ar 48000 -ac 1 -c:a libopus -b:a 64k \
  -cluster_time_limit 4000 -f webm "$work/talk.webm"
ffmpeg -i "$work/talk.webm" -c:a aac -b:a 64k -movflags +empty_moov+default_base_moof \
  -frag_duration 4000000 -f mp4 "$work/talk.m4a"
for ext in webm m4a; do
  rc=0
  REPORT="$work/auto-$ext.json" BROWSE_MS=5000 REQUIRE_TRANSLATION=1 \
    node tests/youtube_autoplay.chrome.cjs "$sense" "$work/talk.$ext" || rc=$?
  echo "Mã thoát kiểm tra đồng bộ $rc"
  python tests/score_live.py "$work/auto-$ext.json" "$work"/talk/{6..10}.txt
done
```

Bỏ `BROWSE_MS` để mở thẳng video. Có thể thay đường dẫn tệp âm thanh bằng URL `https://www.youtube.com/watch?v=…` để chạy trực tiếp khi có mạng. Chế độ URL không thay nội dung trang, không nhấn phát, không tự đóng hộp thoại đồng ý và không giả lập dữ liệu âm thanh. Dùng video nói tiếng Nhật trong 35 giây đầu để kiểm tra.

## Kịch bản nghiệm thu trên Chrome

| Bước | Cách thực hiện | Điều cần kiểm tra |
| --- | --- | --- |
| Cài mới và nạp trước | Dùng hồ sơ thử riêng, chọn Base nhanh, chuẩn bị gói Chrome rồi bật nghe khi video đang dừng | Kiểm tra tên mô hình thực tế trong khung. Ghi riêng thời gian tải lần đầu và lần mở lại. Không báo đã sẵn sàng khi vẫn đang tải. |
| Audio trực tiếp | Tắt tự chọn phụ đề, dùng Alt+L trên video không có phụ đề | Âm thanh vẫn phát bình thường. Câu gốc hiện trước, bản dịch đúng chiều ngay dưới hoặc trên câu gốc. Không cần máy chủ Whisper. |
| Dịch máy | Dùng câu mới ngoài từ điển, thử cả hai chiều với Chrome Translator rồi M2M100 | Ghi bộ dịch thực tế, thời điểm hiện phần tạm và câu hoàn chỉnh. Kiểm tra nghĩa thủ công với người biết cả hai ngôn ngữ. Không tính câu bỏ qua là đạt. |
| Hội thoại nhanh | Phát liên tục 10 phút, có khoảng im lặng, nhạc nền và thay người nói | Đếm đoạn mất, lặp, sai từ, cắt giữa từ và sai nghĩa. So sánh độ trễ đầu và cuối phiên. Bản tạm không được chép vào lịch sử. |
| Tua và tạm dừng | Tua, đổi chiều, tạm dừng phụ đề, mở lại và chuyển tab | Kết quả cũ không chen lên câu mới. Khi chưa đổi phiên, bản dịch đến muộn về đúng dòng trong lịch sử. |
| Có sẵn phụ đề | Mở hai đường phụ đề cùng mốc, sau đó thử YouTube mất gói âm thanh đệm | Ưu tiên phụ đề gốc. Quét không đổi tốc độ, âm lượng hay vị trí. Nghe trực tiếp tiếp tục khi hết dữ liệu. |
| Ngoại tuyến và lỗi | Ngắt mạng sau khi tải, thử lại với hồ sơ chưa có bộ dịch | Phân biệt gói đã lưu và chưa có. Kiểm tra Network để xác nhận không gửi âm thanh hay câu ra ngoài ở chế độ trên máy. |

Để đánh giá phát hành, nên thu ít nhất 100 câu mỗi chiều từ nhiều người nói cho từng cấu hình máy. Báo cáo tỷ lệ có bản dịch đúng nghĩa trên tổng số câu, tỷ lệ mất câu, trung vị và phân vị 95 của thời gian từ cuối lời nói tới bản dịch đầy đủ. Đề xuất kiểm tra phân vị 95 dưới một giây trên máy đích sau khi các mô hình sẵn sàng. Đối với phát trực tiếp, nhận diện và dịch vẫn cần thời gian sau khi đủ ngữ cảnh. Chưa đủ dữ liệu để cam kết ngưỡng này.
