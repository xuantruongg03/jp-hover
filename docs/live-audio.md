# Nghe và dịch Nhật ⇄ Việt ngay trong trình duyệt

## Kết luận

**Bản 2.3.1** thêm nhận diện nhạc tự động vào ZYNO Local. [Xem số đo, kết quả trên hội thoại mới và cách nâng cấp](local-backend.md). Cần chạy lại lệnh cài để tải bộ nhận diện nhạc nếu đang dùng 2.3.0.

**Bản 2.3.0** bổ sung [ZYNO Local và lọc nhạc nền tùy chọn](local-backend.md). Backend chạy trên máy của người học, dùng CPU. Đã đo cả đọc trước và thu âm tab thật trên Chrome. Có tiếng nhạc, tiếng nói chồng hoặc khi phải thu trực tiếp, phụ đề vẫn có thể trễ hoặc dịch sai.

**Bản 2.2.4 chưa đạt mục tiêu một giây.** Ở hai hội thoại mới chưa dùng chỉnh mã, câu đầu trễ 1,72 và 2,57 giây. Bản này sửa lỗi mất đầu video khi trình phát nạp nhiều gói ngắn cùng lúc, tách lời nói tốt hơn khi có tiếng nền và cho phép dùng lại mô hình giữa các video. Các câu cần M2M100 vẫn có thể vượt một giây ngay cả khi nạp sẵn. Đã thử trên Chrome 159 bằng âm thanh cục bộ. Proxy Cloud chặn cả YouTube lẫn Hugging Face trước khi tải trang. [Xem cách đo và những trường hợp còn sai](#kiểm-thử-224).

**Bản 2.2.3** giữ được ý chính ở **17/22 dòng** trong hai bản thu đã dùng để phát triển, so với **11/22** ở bản 2.2.2. Đây là tự đánh giá thủ công. Trong hai lần mở thẳng trang phát thử sau khi chuẩn bị mô hình trên máy, câu đầu trễ 354 ms và 488 ms. Vẫn có trường hợp vượt một giây khi chưa nạp mô hình hoặc phải sinh câu bằng M2M100. Chưa xác minh được trên [video người dùng gửi](https://www.youtube.com/watch?v=bGSIxgnNITk).

**Bài tập có mẫu sẵn.** Trên Google Chrome 159, chế độ SenseVoice và Mẫu câu dịch đúng 27/27 câu tiếng Nhật tổng hợp thuộc phạm vi đã hỗ trợ. Trung vị là **648 ms**, phân vị 95 là **918 ms**, lâu nhất **919 ms** từ lúc dứt lời đến lúc bản dịch đầy đủ hiện trong DOM. Đây là hai bộ bài tập dùng để phát triển tính năng. Các mẫu và bản dịch kỳ vọng do người phát triển đặt ra, chưa được thẩm định độc lập.

**Bản 2.2.2** ưu tiên lời thoại và bản dịch có mốc thời gian do chính video cung cấp, giữ chữ qua khoảng nghỉ ngắn và sửa cách tách câu khi đọc trước. Các phép đo dưới đây dùng bản thu thật trên trang thử. Vẫn còn sai nghĩa ở một số câu dài, từ chuyên môn và khi hai người nói chồng. Chưa xác minh được trên video công khai do người dùng cung cấp vì Chrome báo `ERR_TUNNEL_CONNECTION_FAILED` ngay khi tải trang.

**Lần đo trước với 2.2.1.** Trên trình phát thử trong Chrome, SenseVoice và bộ dịch M2M100 đã nạp trước cho ra tiếng Việt ở 8/8 đoạn WebM và 9/9 đoạn AAC trong bản thu nói về du lịch. Một số câu sai nghĩa. Khi mở thẳng video, các câu đầu vẫn có thể trễ vài giây. Chưa kiểm chứng được trên trang YouTube công khai. [Xem cách đo, các câu sai và kịch bản kiểm thử](#tự-bật-trên-youtube).

**Đọc trước và nghe trực tiếp khác nhau.** Đọc trước cần âm thanh đã có trong bộ đệm hoặc phụ đề có mốc thời gian. Thu âm tab chỉ nhận âm thanh khi đang phát. Máy còn phải đợi khoảng nghỉ, nhận dạng và dịch. Chưa thể cam kết ngưỡng một giây cho hội thoại bất kỳ hay chiều Việt → Nhật.

## Cách sử dụng

1. Khi đã dừng phụ đề, mở **Phụ đề âm thanh → Trong trình duyệt → Nhập hoặc xóa gói nghe ngoại tuyến**. Chọn SenseVoice, tải bản phát hành của k2-fsa theo liên kết trong trang rồi giải nén .tar.bz2. Chọn cùng lúc hai tệp `model.int8.onnx` và `tokens.txt`. Chờ báo đã lưu. Chrome kiểm tra SHA-256 trước khi ghi và trước mỗi lần nạp. Gói chiếm khoảng 240 MB sau khi giải nén. Xóa bộ nhớ đệm hoặc đổi hồ sơ có thể cần nhập lại.
2. Trên tab video chọn **SenseVoice · Chỉ tiếng Nhật · CPU**. Để luyện mẫu câu không cần tải thêm bộ dịch, chọn **Mẫu câu Nhật → Việt**. Với hội thoại tự do chọn **Trên máy · Tự động** và tải gói Chrome nếu được hỗ trợ. Khi Hugging Face bị chặn, dùng **Cài bộ dịch M2M100 → Tải và lưu gói dịch** hoặc nhập sáu tệp của [bản phát hành models-v1](https://github.com/baijunjie/realtime-translator/releases/tag/models-v1). Chọn các tệp có tiền tố `m2m100_418M-` và giữ nguyên tên. Chờ thông báo đã lưu rồi bật lại phụ đề. Dữ liệu khoảng 640 MB, lưu trong bộ nhớ đệm Chrome. Tiện ích đối chiếu SHA-256 của cả sáu tệp trước khi ghi. Thao tác cài chỉ tải dữ liệu mô hình, không gửi âm thanh hay hội thoại ra ngoài.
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

**Luồng xử lý.** Chế độ tự bật chỉ chạy ở trang xem video `/watch?v=…` đang hiển thị, khi tiện ích, chế độ trong trình duyệt và hai tùy chọn tự động đều bật. Chế độ dịch trực tuyến và chế độ máy chủ yêu cầu người dùng tự bật. Nếu đã chọn SenseVoice, tiện ích có thể chuẩn bị mô hình đã nhập ngay lúc tải trang chủ, trang kết quả hoặc video. Mô hình chờ được giải phóng sau 90 giây, hoặc 10 phút nếu bật nạp sẵn lúc mở Chrome. Tắt khung phụ đề giữ nguyên lựa chọn đến khi đổi video trong trang hoặc tải lại. Phiên nghe thủ công trên tab khác được ưu tiên.

Tiện ích ưu tiên đường phụ đề HTML5, các đường phụ đề do YouTube cung cấp và bản chép lời đã mở. Nếu không có, tiện ích đọc gói hoàn chỉnh của trình phát qua MediaSource. Gói có thể được nạp trong nhiều lần hoặc nhiều gói cùng một lần. WebM/Opus dùng mốc thời gian Cluster. MP4/AAC phân mảnh dùng thang thời gian `mdhd` và mốc giải mã `tfdt`. Giới hạn từng luồng là 128 gói và 2 MiB dữ liệu đã ghép, tối đa 512 KiB mỗi gói. Tiện ích không yêu cầu phát lại, tua, thay đổi tốc độ, tải lại video hay bấm nút của YouTube. Livestream, quảng cáo, video có khóa nội dung, nguồn chưa đủ dữ liệu và các dạng luồng khác có thể không có phụ đề tự động.

Khi đọc trước bằng SenseVoice, tiện ích giữ khoảng ngập ngừng ngắn, chấp nhận khoảng nghỉ 160 ms sau 2,9 giây lời thoại và giới hạn lượt nhận dạng ở 5,5 giây. Nếu một đoạn có nhiều câu, mốc token CTC sau dấu kết câu giúp tách thành các dòng theo đồng hồ media. Lời quá ngắn được giữ cùng câu kế tiếp. Mỗi bước CTC dài 60 ms, nên mốc trong câu chỉ là ước lượng.

#### Kiểm thử 2.2.4

**Vì sao trễ hoặc mất câu đầu**

- Khi trình phát nạp hơn 20 gói ngắn trước lần đọc đầu tiên, bộ đệm cũ loại bỏ phần mở đầu dù vẫn còn chỗ. Ba video thử có tiếng nói từ 258, 323 và 294 ms. Trước sửa, phụ đề bắt đầu ở 2.981, 8.201 và 2.673 ms. Nếu chỉ đo từ dòng đầu hiện ra, video thứ nhất sẽ được tính nhầm là đạt với 577 ms. Bản này tăng giới hạn số gói lên 128, vẫn giới hạn dữ liệu ở 2 MiB. Nguồn nạp vượt cả cửa sổ mới vẫn có thể mất đoạn.
- Chọn **Nạp sẵn SenseVoice khi mở Chrome** để khởi tạo bộ nhận dạng với 200 ms tín hiệu im lặng, kiểm tra gói dịch đã cài và xem trạng thái trong popup. Khi tự chuyển video, tiện ích giữ bộ xử lý SenseVoice nếu đang rảnh và còn tương thích. Không chuyển hàng đợi âm thanh. Dừng thủ công, gặp lỗi, tắt tính năng hoặc hết thời gian chờ sẽ giải phóng mô hình. Bật tính năng này tốn thêm RAM.
- Trong chế độ đọc trước tự động, ngưỡng ngắt lời thay đổi theo khoảng yên nhất trong khoảng 6 giây gần đây nếu mức giọng nói đủ cao so với nền. Các mẫu dịch trong trình duyệt dùng thêm từ điển danh từ và kiểm tra cả câu, gồm quan hệ gia đình, so sánh, vị trí, hoạt động và lịch. Câu ngoài phạm vi vẫn cần Chrome Translator hoặc M2M100.

- Khi bộ đọc trước quét xong, mã phiên thu trực tiếp thay đổi. Tiện ích giữ những bản dịch còn đang xử lý cho cùng video và loại bỏ kết quả của video đã đóng. Một lượt trước khi sửa đánh mất bốn bản dịch trong 50 dòng. Trường hợp này có kiểm thử riêng trong tests/live_audio.test.cjs.

**Cách đo.** Chrome 159 trên Linux, hồ sơ tạm với tiện ích MV3 thật, SenseVoice CPU và M2M100 q8 nhập từ máy. Phát WebM/Opus trên trình phát MediaSource cục bộ, giữ nguyên tốc độ, không dừng video, không dùng tabCapture. Số đo tính từ khi lời bắt đầu tới khi bản dịch xuất hiện trong DOM theo đồng hồ video. Mốc độc lập lấy từ tệp WAV bằng FFmpeg. Với các dòng sau dùng mốc do tiện ích phát hiện. Một dòng phải hiện trước cuối câu và trễ dưới 1.000 ms mới được tính là kịp. Cột này chỉ đo thời gian. Tự chấm nghĩa theo từng lượt nói trong bản gốc, yêu cầu giữ được các ý chính, đối tượng, thời gian và phủ định. Chấp nhận cách xưng hô khác nếu không đảo vai người nói. Mỗi lượt có thể gồm nhiều dòng phụ đề.

**So với 2.2.3 trên cùng bản thu.** Chạy ba WebM liên tiếp sau 10.716 ms nạp mô hình trong hồ sơ mới. Không tính thời gian nạp trước vào độ trễ theo lời thoại. Không thấy tạm dừng, tua, đổi âm lượng hay thu tab. Mốc đầu trong bảng này do bộ nghe phát hiện.

| Bản thu Nexdata | Có tiếng Việt | Đúng hạn | Trễ câu đầu | Giữ được ý chính |
| --- | ---: | ---: | ---: | ---: |
| Du lịch | 9/9 | 9/9 | 379 ms | 7/9 |
| Điện thoại | 13/13 | 13/13 | 503 ms | 10/13 |
| Năm câu riêng | 5/5 | 4/5 | 1.432 ms | 2/5 |

Như bản trước, 17/22 dòng của hai hội thoại giữ được ý chính, theo cùng cách chấm ở bảng 2.2.3. Lỗi ký tự tiếng Nhật lần lượt là 38/142 và 23/133. Bài năm câu vẫn thiếu tên địa phương khi hỏi về mưa và mất ý nhờ người khác điều chỉnh nhiệt độ. Ngưỡng một giây chưa đạt ổn định. Phép thử phụ đề Nhật và Việt sẵn có, độc lập với đường âm thanh này, hiện dòng đầu sau 42 ms trên trình phát thử.

**Các phép thử trong lúc phát triển.** Ba hội thoại về phòng, giờ tắm và các mùa trong bộ Kiki set-02, lần chạy 20260525T213201Z-fztc4b, hội thoại 03, 08, 13. Trước khi mở rộng mẫu câu, bản dịch đầu trễ 1.449, 2.484 và 2.511 ms. Khi phát lại với mô hình đã nạp, cả 31 dòng hiện trong hạn, câu đầu trễ lần lượt 296, 419 và 458 ms theo mốc tự nhận dạng. Vẫn nhận nhầm 戸 thành 塔 trong câu yêu cầu đóng cửa và dịch sai mốc năm. Ba bài này đã được dùng để sửa mã. Khi chỉ chờ cố định 10 giây để nạp mô hình, một lượt thử khác mất 4.955 ms cho câu đầu.

**Giọng người đọc.** Ghép năm tệp đầu theo thứ tự tên trong mẫu [Nexdata](https://github.com/Nexdata-AI/234-Hours-Japanese-Speech-Data-by-Mobile-Phone_Reading/tree/865c1418905816743edd8ee4adb7ad40408d219a) có mã T0048G0001S0001, T0048G0004S0002, T0048G0005S0001, T0048G0007S0001 và T0048G0027S0001. Ngưỡng cũ cắt ngang từ khi đủ 5,5 giây, chỉ hiện tiếng Việt ở 3/5 đoạn. Sau sửa hiện 5/5, bốn dòng kịp, câu đầu trễ 3.533 ms. Chỉ câu thứ hai giữ rõ ý chính. SenseVoice nhận 2,7% thành 27%, M2M100 dịch sai nội các và thuật ngữ ô tô. Không dùng kết quả này làm nguồn xác nhận số liệu.

**Đối chứng phần mở đầu.** Phát liền ba bài 04, 11 và 16 thuộc lần chạy 20260525T213201Z-fztc4b, set-02. Mốc tham chiếu lần lượt là 258, 323 và 294 ms. Hai bộ xử lý đã nạp trong 6.593 ms trước khi mở trang. Sau sửa bộ đệm, cả ba câu đầu đều xuất hiện, độ trễ lần lượt 323, 360 và 227 ms. 28/28 dòng kịp hạn. Đây là bộ phát triển, có câu đúng thời gian nhưng sai nghĩa. Bài về quần áo bị nhận nhầm 着ます thành 置きます, và 靴下 bị dịch thành giày thay vì tất.

**Độ chính xác với hội thoại mới.** Ba bài đầu bảng ban đầu chưa được dùng để xây mẫu. Sau lần thử đầu, đã sửa cách dùng từ điển và phân biệt ngày bắt đầu với thời lượng. Khi đo lại, số lượt nói giữ ý tăng từ 7/22 lên 11/22. Đây là 22 lượt nói tổng hợp khác với 22 dòng của hai bản thu Nexdata. Hồ sơ thử mất 10.921 ms để chuẩn bị mô hình trước khi mở bài đầu. Bảng sau dùng số thứ tự lượt nói trong lời thoại gốc.

| Chủ đề theo thứ tự chạy | Lượt giữ ý, đánh số từ 1 | Giữ ý | Dòng đúng hạn | Độ trễ đầu |
| --- | --- | ---: | ---: | ---: |
| Hỏi đường | 1, 3, 4, 6 | 4/6 | 8/8 | 141 ms |
| Nghỉ hè | 1, 3, 4, 6 | 4/6 | 9/9 | 593 ms |
| Thăm phòng | 1, 4, 5 | 3/10 | 12/12 | 531 ms |

Lần trước ba mốc này là 133, 3.096 và 2.181 ms. Mốc đầu tiên chỉ là “Xin lỗi”. Câu hỏi về đồn cảnh sát xuất hiện sau 3 ms tính từ mốc riêng của nó. Khi máy bận đã ghi nhận 1.075 ms với câu hỏi nghỉ hè, dù hai mô hình đều đã nạp. Thời gian chờ không cố định.

Các lỗi còn gặp gồm nhầm hướng “đó” với “đây”, dịch khoảng ngày 10–20 thành số ngày, nhận sai chủ thể và gộp lời của hai người vào một dòng. Khi chấm, lượt có nhiều ý chỉ được tính đúng khi giữ đủ các ý chính. Ví dụ, câu khen đồng hồ đúng một phần nhưng lời cảm ơn lại gắn nhầm vào câu trước. Các con số là tự đánh giá thủ công, chưa có người chấm độc lập.

**Hai bài về bút máy và bốn mùa.** Trước khi thay đổi bộ dịch, câu hỏi về bút máy mất 878 ms và dịch sai thành “mút hàng ngàn năm”. Bài về các mùa hiển thị đủ câu đầu tiếng Nhật nhưng thiếu bản dịch. Tính cả năm bài ở lần đó, chỉ 49/50 dòng kịp và 4/5 đoạn mở đầu hiện tiếng Việt đúng hạn. Đã bổ sung tra danh từ có một nghĩa trong từ điển phân trang đi kèm tiện ích và kiểm tra đầy đủ danh sách từ hai đến sáu lựa chọn. Khi một mục không xác định, cả câu được chuyển cho bộ dịch thông thường.

**Phát lại sau khi sửa.** Hai bộ xử lý đã nạp 10.213 ms trước khi mở trang. Hai bài vừa sửa có 21/21 dòng đúng hạn. Bản thu bút máy có khoảng 1,34 giây im lặng trước khi nói nên tiện ích đọc trước được cả câu đầu. Đây là thời gian theo mốc giọng nói, không phải thời gian dịch máy từ đầu. Câu hỏi bốn mùa trước đó bị mất bản dịch, nay giữ đủ bốn lựa chọn. Chấm thủ công theo thứ tự các lượt nói trong bản gốc.

| Bài | Lượt giữ ý | Giữ ý | Dòng đúng hạn | Độ trễ đầu |
| --- | --- | ---: | ---: | ---: |
| Bút máy, đã dùng chỉnh mã | 1, 2, 3 | 3/6 | 9/9 | 5 ms |
| Bốn mùa, đã dùng chỉnh mã | 1–6, 9 | 7/9 | 12/12 | 521 ms |
| Căn hộ, chưa dùng chỉnh mã | 1, 2, 5, 7, 8, 10 | 6/10 | 19/20 | 1.722 ms |
| Cửa hàng quần áo, chưa dùng chỉnh mã | Không có lượt đủ ý | 0/10 | 10/11 | 2.572 ms |

Hai lượt đầu vừa được cải thiện không giải quyết hết lỗi dịch tự do. Chẳng hạn “tìm thấy trong hộp” thành “tôi ở trong hộp”, và lời rủ đi chơi bị dịch thành câu hỏi phủ định.

**Hai bài độc lập chưa đạt.** 31/31 dòng hiện tiếng Việt nhưng hai câu đầu đều vượt một giây và chỉ 6/20 lượt nói giữ đủ ý theo đánh giá thủ công. Bài căn hộ có 3 lỗi ký tự trên 181 ký tự. Bài cửa hàng có 6 lỗi trên 154 ký tự. Bộ dịch nhầm “ngày 10 tháng trước” thành “10 tháng trước” và váy thành áo. Ở bài cửa hàng có nhiều cụm dịch được một phần, nhưng khi chấm theo cả lượt nói, lời mời đi kèm câu chào bị mất, loại trang phục bị đổi, lời đồng ý bị gộp vào câu hỏi và hành động cởi áo bị đảo vai. Không dùng số dòng được hiển thị làm điểm dịch đúng. Ưu tiên tiếp theo là đánh giá bộ dịch Nhật → Việt khác trên cùng lời Nhật và cải thiện tách lượt nói. Không thể kết luận rằng chỉ cần tăng tốc nhận dạng là đủ.

**Nghiệm thu.** Đã chạy 94 kiểm thử Node.js và bảy kịch bản Chrome riêng về bật tự động, lỗi thu tab, bộ đệm trên hai loại trang, phụ đề có sẵn, gói mô hình, bố cục và tra cứu. Tất cả đều qua. Phép đo thời gian trên bảy hội thoại ở hai lượt trên trả mã 1 như thiết kế vì chỉ 5/7 câu đầu và 79/81 dòng kịp hạn. Năm bài đầu đã dùng để phát triển, hai bài cuối đánh giá riêng. Không ghi nhận tua, tạm dừng, thay đổi âm lượng hay thu tab trong các bài phát nối tiếp.

**Đo lại với hội thoại mới**

Dữ liệu [Kiki JLPT](https://github.com/abdatta/kiki-jlpt/tree/d5614e1b70c57d9ea008f09bd7d6b7ea52598625/curated) gồm hội thoại tiếng Nhật tổng hợp hai giọng. Đối chiếu với trường `text[].japanese` theo đúng mã bài ở `curated/sets/set-02.json`. Không đóng gói tệp âm thanh hay mô hình vào tiện ích.

```bash
# Đặt CHROMIUM, M2M_DIR và sense như trong phần tái hiện.
work=$(mktemp -d)
base=https://raw.githubusercontent.com/abdatta/kiki-jlpt/d5614e1b70c57d9ea008f09bd7d6b7ea52598625/curated/audio/set-02
files=()
for id in 20260525T213201Z-fztc4b-convo-21 20260630T085023Z-evotis-convo-08 \
          20260713T013707Z-egqgu4-convo-19 20260525T213201Z-fztc4b-convo-27 \
          20260710T045109Z-zj93kc-convo-08 20260713T013707Z-egqgu4-convo-07 \
          20260713T013707Z-egqgu4-convo-16
do
  curl -fSL "$base/set-02-$id.wav" -o "$work/$id.wav" || exit 1
  ffmpeg -loglevel error -i "$work/$id.wav" -c:a libopus -cluster_time_limit 1000 "$work/$id.webm" || exit 1
  files+=("$work/$id.webm")
done
WAIT_READY=1 FIRST_ONSETS_MS=251,185,160 REPORT="$work/video.json" \
  node tests/youtube_autoplay.chrome.cjs "$sense" "${files[@]:0:3}"
WAIT_READY=1 FIRST_ONSETS_MS=1342,190,279,242 REPORT="$work/next.json" \
  node tests/youtube_autoplay.chrome.cjs "$sense" "${files[@]:3}"
python3 tests/score_live.py --playlist "$work"/video.json{,.1.json,.2.json} "$work"/next.json{,.1.json,.2.json,.3.json}
```

Trên từng WAV, lấy thời điểm kết thúc khoảng lặng đầu tiên với `ffmpeg -i file.wav -af silencedetect=n=-40dB:d=0.06 -f null -`. `FIRST_ONSETS_MS` kiểm tra độ lệch mốc mở đầu dưới 500 ms và tính trễ theo mốc tham chiếu. Cần đối chiếu nội dung riêng, đặc biệt nếu chỉ những tiếng đệm như “xin lỗi” được dịch kịp. Dùng `MAX_FIRST_LAG_MS=1000 MAX_LAG_MS=1000 REQUIRE_TRANSLATION=1` để dừng tại lần trượt đầu tiên. `WAIT_READY=1` chỉ chờ bộ nghe và bộ dịch sẵn sàng trước khi mở video đầu tiên, bỏ biến này để đo khởi động nguội. Mỗi video sau mở ngay, phải dùng lại tài liệu offscreen và không can thiệp phát video. Lệnh chấm cả danh sách trả về mã 1 khi có bất kỳ dòng nào thiếu hoặc trễ, vẫn in kết quả từng bài. Tệp báo cáo kế tiếp mang hậu tố `.1.json`, `.2.json`, v.v.

**Kiểm tra dịch vụ.** Thử trực tiếp URL video bGSIxgnNITk trên Chrome với tiện ích 2.2.4 trong và ngoài sandbox đều dừng tại ERR_TUNNEL_CONNECTION_FAILED. Proxy trả HTTP 403 CONNECT cho www.youtube.com và huggingface.co. Bản nháp quyền mạng Cloud đã có các tên miền cần thiết. Phiên chạy vẫn chỉ được phép kết nối nhóm máy chủ gói phần mềm. Chưa đo được trên video đó và chưa kiểm tra được quyền tài khoản Hugging Face.

#### Kết quả và giới hạn của 2.2.3

**Ba thay đổi chính**

1. **Phụ đề có mốc thời gian.** Với một câu bị chia khác nhau ở hai ngôn ngữ, ghép tối đa bốn dòng liền nhau nếu hai đầu khớp trong sai số 10% và không quá 350 ms. Giữ mốc gốc từng câu Nhật để nghe lại. Khi đường Việt phản hồi chậm, sau 120 ms kể từ khi nhận lời Nhật thì bắt đầu dịch trên máy. Bản Việt đến sau chỉ được ghép vào đúng video.
2. **Nhận dạng có ngữ cảnh.** Nếu có ít nhất ba giây dự phòng và một trong hai đoạn ngắn tối đa hai giây, chạy lại SenseVoice trên cặp âm thanh trong bộ đệm, giữ khoảng nghỉ và tách bằng mốc token CTC. Cặp dài tối đa 6,95 giây. Chỉ thay lời chưa hiển thị khi hai cách nhận dạng gần nhau và kết quả mới khớp trọn mẫu dịch. Bỏ qua khi đã tua, số hoặc phủ định thay đổi hay đang đến sát mốc phát. Câu mở đầu không phải đợi lượt thứ hai. Bổ sung một số mẫu câu nói về hành động, thời, đồ ăn và câu đang liệt kê. Việc chọn mẫu cũng góp phần tăng điểm trên hai đoạn phát triển.
3. **Nạp sớm.** Chọn SenseVoice và bật **Nạp sẵn SenseVoice khi mở Chrome** trong phần Phụ đề âm thanh nếu đủ RAM. Mặc định tắt. Khi bật, khởi tạo gói đã cài lúc bật tùy chọn hoặc khởi động Chrome. Chỉ dùng ở chế độ trong trình duyệt, với tự bật và tự chọn phụ đề YouTube. Không thu tab, không tự tải gói mới. Giữ chờ tối đa 10 phút nếu chưa dùng, có thể tốn hơn 1 GB RAM. Chế độ chuẩn bị trên trang YouTube khi chưa bật tùy chọn có thời gian chờ 90 giây. Có thể rê chuột lên dòng thông tin phụ đề để xem chênh lệch với mốc câu. Nếu vừa tua vào giữa câu, số này bao gồm phần đã tua qua.

**Cách đo.** Chrome 159 trên Linux, SenseVoice CPU và M2M100 q8, bản thu Nexdata WebM/Opus phát trên trang MediaSource thử. Chế độ nạp sẵn dùng hồ sơ mới, bật tùy chọn khi đã cài gói và để Chrome ở trang tiện ích 10 giây, sau đó mở thẳng video. Không mở trước trang chủ YouTube, dừng video hay điều chỉnh tốc độ. Phép thử kiểm tra chưa có phiên nghe và số tab thu âm bằng 0 khi đang chờ. Không cộng 10 giây này vào độ trễ phụ đề. Lượt chưa nạp mở thẳng trang phát ngay sau khi cài gói. Thời gian tính theo đồng hồ video, lấy mốc bản dịch xuất hiện trong DOM trừ mốc câu do bộ nhận dạng ước lượng, không đo từ âm tiết đầu do người chấm đánh dấu.

| Tình huống | Dòng có tiếng Việt | Trễ câu đầu | Dưới 1 giây và trước cuối câu |
| --- | ---: | ---: | ---: |
| Du lịch, nạp sẵn | 9/9 | 354 ms | 9/9 |
| Điện thoại, nạp sẵn | 13/13 | 488 ms | 13/13 |
| Du lịch, chưa nạp | 8/9 | 6.115 ms | 6/9 |
| Du lịch, chưa nạp, chạy riêng | 8/9 | 5.206 ms | 5/9 |
| Năm câu độc lập, nạp sẵn | 5/5 | 1.542 ms | 4/5 |
| Năm câu độc lập, nạp sẵn, chạy riêng | 5/5 | 1.159 ms | 4/5 |
| Sáu câu tổng hợp, nạp sẵn | 6/6 | 7 ms | 6/6 |

Bài du lịch chưa nạp và bài năm câu đều trượt ngưỡng. Các lượt đầu có tiến trình thử khác dùng chung CPU. Đã đo lại các lượt trượt khi chỉ chạy một bài. Trong hai lần mở khi chưa nạp, câu thứ ba chưa kịp hiện bản dịch ở khung chính. Thử thay bộ chạy ONNX bằng bản chỉ hỗ trợ CPU và tăng lượt dịch khởi động cho kết quả 1.683 ms ở câu đầu năm câu độc lập. Thử ưu tiên dịch câu đầu bằng cách hoãn nhận dạng câu tiếp theo vẫn trễ 1.231 ms. Không đưa hai thử nghiệm này vào bản phát hành.

**Đo ngoài hai bài phát triển.** Năm câu đều có tiếng Việt hoặc chuỗi số. Khi tự đối chiếu, chỉ hai dòng giữ đủ ý, gồm chuỗi số và câu hỏi về công ty. Ba dòng còn lại thiếu tên địa phương trong câu hỏi về mưa, mất sắc thái nhờ người khác điều chỉnh nhiệt độ, hoặc dùng từ mơ hồ cho chỉ số không khí. Không cộng các dòng này vào điểm hai bài phát triển. Sáu câu tổng hợp khớp toàn bộ đáp án cố định, trễ tối đa 17 ms. Không dùng chúng để ước lượng chất lượng dịch máy.

**Đối chiếu nghĩa.** Giữ nguyên số dòng, thứ tự và tiêu chí chấm của 2.2.2. Phần trong bảng là số thứ tự dòng từ 1 trong báo cáo JSON. Từng bản ghi ngắn nên chưa thể suy rộng ra tiếng Nhật tự do, nhất là video có nhạc nền hay nhiều người nói cùng lúc.

| Bản thu | Giữ ý | Thiếu ý hoặc khó hiểu | Sai ý chính | Lỗi ký tự lời Nhật |
| --- | --- | --- | --- | --- |
| Du lịch | 1, 2, 4, 6, 7, 8, 9 | 5 | 3 | 39/142, không đổi |
| Điện thoại | 1, 2, 5, 7, 8, 9, 10, 11, 12, 13 | 3, 4 | 6 | 23/133, trước 28/133 |

Ví dụ, dòng 7 bài du lịch giữ được ý làm việc này ở đây là vui nhất. Dòng 8, 11 và 12 bài điện thoại lần lượt nhận lại được 生姜焼き, 食べてきました và 三食. Còn sai ở đoạn nói chồng, câu giữa bữa sáng và trưa, và mệnh đề về ấn tượng chuyến đi. Ở cả hai bài, câu đầu khớp mẫu có sẵn. Cần đo riêng trên câu đầu chưa có mẫu.

**Kiểm thử đường phụ đề và trang thật.** Bài thử Chrome riêng dùng trang cục bộ có hai đường JSON3, câu đầu xuất hiện sau 19 và 82 ms trong hai lượt. Bài thử kiểm tra giới hạn 1 giây, lỗi 403, tua, đổi video, phản hồi chậm và không thu tab. Trên URL công khai `bGSIxgnNITk`, Chrome với tiện ích trả `ERR_TUNNEL_CONNECTION_FAILED` trước khi tải tài liệu. Proxy cũng từ chối CONNECT tới Hugging Face và YouTube với HTTP 403. Chưa biết video có phụ đề gốc hoặc cho phép tải các đường phụ đề hay không.

**Tái hiện 2.2.3.** Dùng các tệp WebM và biến đường dẫn trong phần tái hiện ở cuối tài liệu. Cần cài cả gói dịch và gói nghe cho các lượt âm thanh. Bỏ `STANDBY_MS` và `BROWSE_MS` để thử mở thẳng khi mô hình chưa nạp. `MAX_FIRST_LAG_MS` kiểm tra câu đầu đã ghi nhận. Đối chiếu với câu đầu của bản chép tay để phát hiện mất hẳn câu. `MAX_LAG_MS` kiểm tra mọi dòng. Khi Chrome có quyền truy cập YouTube, thay đầu vào bằng URL bên dưới để thử chính trang công khai.

```bash
export M2M_DIR=/duong/dan/thu-muc-chua-sau-tep-m2m100
STANDBY_MS=10000 EXPECT_LINES=13 REQUIRE_TRANSLATION=1 MAX_LAG_MS=1000 NO_FLASH=1 REPORT="$work/phone223.json" \
  node tests/youtube_autoplay.chrome.cjs "$sense" "$work/telephone.webm"
STANDBY_MS=10000 EXPECT_LINES=9 REQUIRE_TRANSLATION=1 MAX_LAG_MS=1000 NO_FLASH=1 REPORT="$work/travel223.json" \
  node tests/youtube_autoplay.chrome.cjs "$sense" "$work/talk.webm"
MAX_FIRST_LAG_MS=1000 REPORT="$work/cold223.json" \
  node tests/youtube_autoplay.chrome.cjs "$sense" "$work/talk.webm"
MAX_FIRST_LAG_MS=1000 REPORT="$work/public223.json" \
  node tests/youtube_autoplay.chrome.cjs "$sense" 'https://www.youtube.com/watch?v=bGSIxgnNITk'
```

Bộ thử bổ sung gồm năm tệp [Nexdata 474 Hours, phiên bản cố định](https://github.com/Nexdata-AI/474-Hours-Japanese-Speech-Data-By-Mobile-Phone/tree/c7ddb10706513356b604937f41be0c78887da9b7) từ 1.wav đến 5.wav, ghép theo thứ tự số bằng cùng thiết lập Opus. Các câu độc lập có tên địa phương, số, câu hỏi và yêu cầu. Phép đo DOM tính cả chuỗi toàn chữ số. Trước đó trình đo chỉ đếm dòng có ít nhất một ký tự Nhật.

#### Kiểm tra nguồn lời thoại trong 2.2.2

| Trên khung | Nguồn và cách xử lý |
| --- | --- |
| YouTube · CC gốc | Lấy đường phụ đề của video đang phát. Ưu tiên bản do người đăng cung cấp. |
| YouTube · CC tự động | Dùng lời do YouTube nhận diện nếu không có bản gốc phù hợp. |
| Phụ đề gốc | Hai dòng khớp theo thời gian. Không cần gọi mô hình dịch cho dòng này. |
| YouTube tự dịch | Chỉ khi đã cho phép trong popup, thiếu bản Việt gốc và YouTube công bố hỗ trợ tiếng Việt. |
| Quét nền hoặc Bản quét | Nhận dạng âm thanh đã có trong trình phát. Khi Whisper lặp bất thường ở câu tiếng Nhật và đã cài SenseVoice, thử nhận dạng lại một lần trên cùng đoạn âm thanh. |
| Mẫu câu, Chrome hoặc M2M100 | Dịch tại chỗ. Phần mềm có thể nhận sai lời trước khi dịch. |

Tiện ích chỉ đọc đường phụ đề Nhật và Việt cùng nguồn YouTube, khớp mã video, không theo chuyển hướng, không kèm cookie, tối đa 4 MiB mỗi phản hồi. Tùy chọn xin bản dịch của YouTube mặc định tắt. Khi bật, YouTube nhận yêu cầu phụ đề của chính video bằng tiếng Việt. Tiện ích không gửi bản thu hoặc lời nhận diện từ tab cho YouTube. Nếu không có dữ liệu, tiện ích vẫn có thể nghe bộ đệm. Khi chuyển video, kết quả cũ không được ghép với video mới.

**Các phép thử mới.** Dùng hai ngữ cảnh JavaScript thực của tiện ích trong Chrome với dữ liệu JSON3 kiểm soát được. Thử phụ đề lệch thời gian, tua, đổi video trong cùng trang, lỗi HTTP, không có bản Việt và bật tùy chọn dịch YouTube. Kiểm tra riêng mã gọi GPU trong thư viện ONNX Runtime với môi trường Windows giả lập. Cảnh báo `powerPreference` chỉ liên quan tới chọn GPU. Bản vá ở `ort-wasm-simd-threaded.asyncify.mjs` bỏ trường này trên Windows. Khi thay thư viện cần chạy lại `tests/caption_quality.test.cjs`. Máy thử Linux không có WebGPU để kiểm chứng phần cứng Windows.

**Độ mượt.** Trình phát giữ câu hiện tại qua khoảng nghỉ tối đa 450 ms nếu đã biết mốc câu kế tiếp. Chữ mới vẫn hiện đúng mốc, thao tác tua xoá chữ cũ ngay và nút nghe lại vẫn dùng mốc ban đầu. Chỉ số `shortGaps` đếm khoảng trắng ngắn giữa hai dòng, không tính lúc bắt đầu và kết thúc video. Khi chọn độ dài khoảng nghỉ cho bộ nhận dạng, loại tối đa 280 ms âm thanh đệm trước tiếng nói.

#### So sánh 2.2.1 với 2.2.2 khi đọc trước bằng âm thanh

Chạy cùng mã đo `tests/youtube_autoplay.chrome.cjs` trên bản GitHub `9c2cb7c` và bản mới. Chrome 159.0.8154.112 phát WebM/Opus từ hai bản thu hội thoại Nhật thật của Nexdata qua MediaSource trên trang thử, không có phụ đề. Từng lượt dùng hồ sơ mới, nhập SenseVoice CPU và M2M100 q8, ở trang chủ thử 10 giây để nạp mô hình rồi mở video. Tiện ích không can thiệp phát lại và không thu tab.

| Hội thoại | Bản | Dòng có tiếng Việt | Khoảng trắng ngắn | Lỗi ký tự tiếng Nhật | Trễ lớn nhất |
| --- | --- | ---: | ---: | ---: | ---: |
| Du lịch | 2.2.1 | 8/8 | 5 | 42/142 | 320 ms |
| Du lịch | 2.2.2 | 9/9 | 0 | 39/142 | 338 ms |
| Điện thoại | 2.2.1 | 14/14 | 8 | 30/133 | 1.958 ms |
| Điện thoại | 2.2.2 | 13/13 | 0 | 28/133 | 456 ms |

Các dòng là đoạn do tiện ích tách được. Một thay đổi cách tách câu có thể làm tăng hoặc giảm số dòng trên cùng bản thu. Độ trễ là thời điểm xuất hiện bản dịch trong khung chính trừ mốc bắt đầu do bộ nhận dạng ước lượng, tính theo đồng hồ video. Phép đo này dùng âm thanh đã nạp trước. Sai số của mốc bắt đầu và thời gian khởi động mô hình khi mở thẳng video có thể làm người nghe cảm thấy trễ hơn. Mỗi ô là một lượt đo, không đại diện cho mọi video hay máy.

**Đối chiếu nghĩa.** Bản 2.2.2 nhận đúng 10 giờ sáng ở đầu cuộc điện thoại, bản cũ nghe thành 11 giờ. Các mẫu mua hàng và liệt kê xử lý cả tên món, cửa hàng và tiếng đệm. Ví dụ, câu có 生姜焼き弁当 nay hiện “Mua cơm hộp thịt xào gừng của Hotto Motto…” thay vì lặp “mua đồ ăn nóng”. Đã dùng chính các bản thu này khi điều chỉnh tính năng. Đoạn hai người nói chồng trong bài du lịch vẫn mất ý hỏi nơi nào vui nhất. Ở đoạn điện thoại, mô hình vẫn nhầm 三食 (ba bữa) với 三色 (ba màu). Không dùng số dòng có chữ để suy ra tỷ lệ dịch đúng.

**Đánh giá nghĩa theo từng dòng.** Đánh số dòng từ 1 theo thứ tự phát trong tệp JSON. Đọc đối chiếu thủ công với bản chép tiếng Nhật. Chỉ xếp “giữ ý” nếu dòng Việt truyền đạt ý chính của phần tương ứng, bao gồm thời gian, món ăn và hành động khi có. Một ý nối sang câu sau được chấm theo phần phát trong dòng. Đây là tự đánh giá trên hai mẫu ngắn đã dùng để tối ưu, chưa có người đánh giá độc lập.

| Bản thu | Giữ ý | Thiếu ý, đổi sắc thái hoặc khó hiểu | Sai ý chính |
| --- | --- | --- | --- |
| Du lịch | 1, 2, 4, 8, 9 | 5, 6 | 3, 7 |
| Điện thoại | 1, 2, 5, 7, 9, 13 | 3, 4, 10 | 6, 8, 11, 12 |

Ví dụ, dòng 7 bài du lịch nói hoạt động đã làm ở đây vui nhất, bản dịch lại nói đây là nơi vui nhất. Dòng 11 bài điện thoại đổi việc đã ăn thành việc sẽ ăn. Với tiêu chí trên chỉ 11/22 dòng giữ ý, dù cả 22 đều hiện tiếng Việt kịp thời. Ưu tiên phụ đề có sẵn khi học để giảm nguy cơ nhận dạng sai.

**Các bài kiểm tra bổ sung.** Cùng hội thoại du lịch ở định dạng MP4/AAC sau khi nạp mô hình có 9/9 dòng kịp trong một giây, trễ tối đa 367 ms, không có khoảng trắng ngắn, CER 38/142. Khi máy chủ thử trả HTTP 403 cho đường phụ đề Nhật, Chrome chỉ yêu cầu một lần rồi tự dùng âm thanh. Bản thu du lịch có 9/9 dòng tiếng Việt với độ trễ tối đa 346 ms. Sáu câu hội thoại tổng hợp khớp cả tiếng Nhật lẫn bản dịch kỳ vọng, trễ tối đa 12 ms sau khi đã nạp mô hình. Bộ thử riêng về phụ đề có sẵn dùng JSON3 giả lập, không chứng minh video công khai cho phép lấy phụ đề.

**Mở thẳng video khi mô hình chưa nạp.** Trên cùng WebM du lịch của bản 2.2.2, cả 9 dòng cuối cùng đều hiện tiếng Việt. Ba câu đầu chậm lần lượt 4.317 ms, 2.320 ms và 1.941 ms. Chỉ 6/9 dòng kịp trong một giây. Mô hình đã cài vào Chrome vẫn cần thời gian khởi tạo. Khi chưa có phụ đề sẵn, không thể đảm bảo lời dịch đồng bộ từ khung hình đầu.

#### Kết quả phát tự động với âm thanh thật ở bản 2.2.1

Chrome 159.0.8154.112, tiện ích MV3, SenseVoice CPU, tiếng Nhật sang tiếng Việt, dịch tự động. Mỗi lượt dùng hồ sơ mới và nhập cả hai gói qua giao diện. Playwright cấp trang thử dạng YouTube, phát dữ liệu MediaSource thật qua thẻ video, không có phụ đề sẵn. Không nhấn Quét nền, dừng, tua, đổi âm lượng hoặc tốc độ. Không thu tab khi đọc trước. Trình phát công khai của YouTube chưa truy cập được.

Bài thử lấy thời điểm dòng tiếng Việt xuất hiện trong DOM trừ mốc bắt đầu của câu **do bộ nhận dạng xác định**, theo đồng hồ video. Mốc này có thể lệch so với lúc người thật bắt đầu nói. Chỉ tính bản dịch cuối xuất hiện ở khung chính. Một câu đến sau khi hết lời được ghi nhận là muộn dù người xem vẫn có thể đọc lại. Chế độ đã nạp trước mô phỏng 10 giây ở trang chủ trước khi mở hội thoại, 6 giây với bài tập. Không có khoảng đợi sau khi mở video. CER là tỷ lệ ký tự sai của lời gốc so với bản chép tay, không đo chất lượng tiếng Việt.

| Dữ liệu và cách mở | Dòng có tiếng Việt | Thời gian và nội dung |
| --- | ---: | --- |
| Hội thoại du lịch 23,5 giây, WebM/Opus, đã nạp | 8/8 | Trước đây 3/8. Lượt cuối câu đầu trễ 294 ms, các câu sau 2–14 ms. Hai lượt trước có độ trễ lớn nhất 326 và 417 ms. CER 42/142. |
| Cùng hội thoại, MP4/AAC, đã nạp | 9/9 | Trước đây 3/9. Lượt cuối câu đầu trễ 237 ms, các câu sau 3–10 ms. Lượt trước trễ tối đa 377 ms. CER 38/142. |
| Cùng hội thoại, WebM, mở thẳng | 8/8 | Hai lượt trễ 4,24–4,63 giây ở câu đầu. Hai câu kế tiếp cũng muộn hơn một giây. Không đạt yêu cầu đồng bộ khi mở thẳng. |
| Sáu câu tổng hợp, WebM, mở thẳng | 6/6 | Trước đây 5/6. Khớp cả hai ngôn ngữ. Hai câu đầu trễ 3.320 và 1.438 ms, bốn câu sau 3–5 ms. |
| Sáu câu tổng hợp, AAC, đã nạp | 6/6 | Khớp cả hai ngôn ngữ. Trễ 2–9 ms. |
| Điện thoại về bữa ăn 33,3 giây, WebM, đã nạp | 14/14 | Trước khi chạy thử bộ giải mã, hai lượt chỉ đạt 12/14. Sau đó 13/14 câu dưới một giây. Câu đầu trễ 1.866 ms. CER 30/133. Bài kiểm tra thời gian thất bại. |

**Đọc lại bản dịch.** Với WebM du lịch, bốn dòng dùng mẫu hỗ trợ trên máy, bốn dòng dùng M2M100. Có bổ sung mẫu trong quá trình thử với bản thu này. Câu hỏi về chuyến đi vui nhất và câu hỏi nghĩa của 楽しい truyền đạt đúng ý. Đoạn có hai người nói chồng bị nhận sai thành どこ一番楽しかったそういついたやつやった楽しい。 Bản dịch “Thật vui vẻ, người nào đó đã làm được điều đó” không truyền đạt câu hỏi nơi nào vui nhất. Câu dài về ấn tượng chuyến đi thiếu ý “mừng vì đã đến đây”. Trong bản thu điện thoại, ASR nghe 十時 (10 giờ) thành 十一時 (11 giờ) ngay câu đầu. Mô hình dịch sai tên món 生姜焼き弁当. Không suy ra độ chính xác từ số dòng có chữ.

#### Những lỗi cần kiểm tra khi thay mô hình hoặc giao diện

- **Whisper lặp cụm từ.** Thử 32 lần “このように、” và biến thể ngắt bằng dấu câu. Bộ giải mã dừng sớm khi thấy chu kỳ lặp và giới hạn số token theo độ dài âm thanh. Lớp lọc kết quả chặn thêm đầu ra lặp trước khi hiển thị hoặc dịch. Đoạn lỗi bị bỏ, không tự suy đoán lời thoại. Câu kế tiếp và lặp tự nhiên hai lần vẫn phải hiện. Bài thử dùng chuỗi token giả lập với bộ xử lý logits thật. Máy Cloud không có bộ điều hợp WebGPU để kiểm chứng đúng GPU trong ảnh.
- **Chậm khi nạp gói.** Khi mở YouTube, đưa gói đã cài vào bộ nhớ và giữ chờ tối đa 90 giây. Chạy thử M2M100 với một dấu câu, tối đa ba token, để khởi tạo bộ giải mã trước khi có lời thoại. Kết quả chạy thử không vào phụ đề hay lịch sử. Không tự tải gói mới trên trang chủ. Thử cả khi mở thẳng. Trong 10 giây đầu, giữ phần âm thanh đã nạp nếu chưa tua. Câu đã quá giờ hiện tối đa 1,25 giây với nhãn “Câu đến muộn” khi chưa có câu mới. Nếu có câu đúng thời điểm, ưu tiên câu đó, lưu câu cũ để nghe lại. Khi người dùng tua, không phát lại câu cũ.
- **Gói dịch bị thiếu hoặc hỏng.** Thử chọn thiếu tệp và sai SHA-256, xác nhận bộ nhớ đệm không nhận gói hỏng. Khi bộ dịch chưa sẵn sàng, mẫu câu vẫn chạy độc lập. Khi dịch lỗi, hiển thị hướng dẫn hoặc cảnh báo trong vùng dòng thứ hai. Chế độ trên máy không chuyển sang dịch trực tuyến.
- **Giao diện.** So sánh vị trí và kích thước khung, thanh kéo, ô lời gốc và nút đóng ở độ rộng thường và hẹp. Kiểm tra im lặng, chờ dịch, câu dài, cảnh báo và câu kế tiếp. Các hình chữ nhật đo được không dịch chuyển. Câu dài cuộn trong từng vùng. Kiểm tra thêm đổi tab, toàn màn hình, kéo và đặt lại, nghe lại và bật tắt phụ đề.

#### Thu âm tab trực tiếp cùng bản thu du lịch

Trong Chrome 159, đặt `MODEL=sense-ja GAP_MS=0` và nhập M2M100. Có 12 đoạn tiếng Nhật và 10 đoạn hiện bản dịch cuối khi còn ở khung chính. CER 48/142. Trung vị từ khi phát hiện hết tiếng tới trạng thái cuối của dòng đang hiển thị là 1.431,5 ms trên 12 dòng, gồm hai dòng chỉ có tiếng Nhật. Tính riêng **10 bản dịch cuối**, trung vị là **1.657,5 ms**, chậm nhất 2.494 ms. Những bản dịch đến muộn chỉ cập nhật lịch sử. Khi nghe trực tiếp, câu chờ quá cũ có thể bị bỏ để theo kịp âm thanh.

### Đọc trước âm thanh

Khi có dữ liệu âm thanh phía trước vị trí phát, tiện ích nhận dạng trước rồi dịch các câu sắp đến trong phạm vi 15 giây. Khi quét, mô hình được nghe lại tối đa 280 ms trước khi âm lượng vượt ngưỡng để tránh mất phụ âm nhỏ. Mốc hiển thị được tính riêng theo lúc bắt đầu có tiếng. Tiện ích hẹn lần kiểm tra tiếp theo theo tốc độ phát và mốc chuyển câu, rồi đọc lại `video.currentTime` để tránh chạy trước video khi bị đứng hình.

**Cách thử trên Chrome 159.** Ghép các tệp 15, 16, 18, 20, 25, 26 do `tests/make_live_clips.py` tạo, thêm một giây im lặng trước câu đầu và sau mỗi tệp, mã hóa thành video MP4/AAC dài 16,098 giây. Mở dưới dạng Blob cùng nguồn, không gắn phụ đề. Nạp SenseVoice và chọn Mẫu câu Nhật → Việt. Giữ video ở giây 0, bấm **Quét nền**, chờ quét xong rồi phát ở tốc độ 1×. Dùng `MutationObserver` ghi thời gian video khi cả lời gốc và bản dịch có trong DOM. Trừ đi thời gian mẫu PCM đầu tiên của câu có biên độ tuyệt đối từ 0,012. Số âm nghĩa là chữ hiện sớm.

| Lượt | Thời gian quét khi tạm dừng | Đúng cả hai dòng | Độ lệch từng câu so với đầu lời nói (ms) |
| --- | ---: | ---: | --- |
| 1 | 2.917 ms | 6/6 | +3, −5, −2, +1, −4, −11 |
| 2 | 2.921 ms | 6/6 | +2, −5, −2, +2, +1, −11 |

Cùng video khi chỉ nghe trực tiếp, cả 6 bản dịch xuất hiện sau khi **dứt lời** 581–724 ms. Quét trước chuyển thời gian xử lý sang lúc chuẩn bị. Sai lệch trên đo theo đồng hồ video, chưa tính độ trễ loa hoặc vẽ màn hình. Kết quả chỉ áp dụng cho sáu câu tổng hợp đã có mẫu dịch, chưa xác minh trên YouTube thật, hội thoại tự do hoặc máy có tốc độ khác.

### Hội thoại thật trong lần đo trước khi có gói dịch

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
- Chrome báo `downloadable` cho cả hai chiều. Đã thử tải qua thao tác người dùng trong hồ sơ thử, chưa có gói cài sau 25 giây. Các máy chủ cập nhật của Google cũng bị giới hạn. Đã thử M2M100 với câu tự do Nhật → Việt bằng tệp nhập thủ công. Chưa xác minh chiều Việt → Nhật hay hoạt động trên YouTube công khai.
- Thử kết nối lại trong và ngoài sandbox đều bị proxy từ chối trước khi tới hai dịch vụ. Chrome trả `ERR_TUNNEL_CONNECTION_FAILED` với trang xem trực tiếp. Việc tải từng tệp bằng dòng lệnh từ GitHub và nhập qua giao diện đã thành công. Nút tải trực tiếp từ GitHub cần thử lại trên mạng có chứng chỉ trình duyệt hợp lệ.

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

- 77/77 kiểm thử Node.js đạt, không bỏ qua bài nào. Bao gồm hai tần số 44,1 và 48 kHz, hàng chờ, chuyển nguồn, dừng, đổi chiều, nạp trước, dự phòng CPU, lịch sử và gói dịch chậm. Các bài về đọc trước kiểm tra âm đầu nhỏ nằm giữa hai gói âm thanh, mốc câu trong kết quả CTC, giới hạn nguồn, gói MP4/WebM bị chia nhỏ và đồng bộ khi phát 2×, đứng hình hoặc tạm dừng. Bài kiểm tra phần dịch tạm dùng TextStreamer thật với token giả lập.
- Hai mô hình Whisper nhanh chọn đúng chiều Việt → Nhật rồi Nhật → Việt trong cùng phiên. Bài này xác minh định tuyến, chưa xác minh đúng nghĩa câu tiếng Việt. Đoạn Nhật liên tục 8,16 giây cho 5 đoạn văn bản với Base nhanh, có lỗi nhận từ và không có bản dịch. Đoạn Việt dài 3,74 giây cho 2 đoạn, có một lần chờ 221 ms và nhận diện tới 1.574 ms.
- Kiểm tra Chrome qua hồ sơ riêng đã qua các kịch bản phát liên tục, tạm dừng, chuyển tab, toàn màn hình, phụ đề theo thời gian, tra từ, lưu cài đặt mô hình và từ chối tệp thiếu hoặc sai SHA-256. Hai bài audio_scan dùng mô phỏng đầu ra mô hình và luồng thu. Biến thể YouTube dùng gói âm thanh thử từ máy.
- Câu 今日は何を食べますか từng không có bản dịch khi thiếu bộ dịch máy. Phiên bản hiện tại có thể dịch bằng mẫu câu. Không dùng câu này để nghiệm thu M2M100.

Một lượt thử riêng với 6 giây đệm đặc trưng ở Base cho trung vị 530,5 ms trên 14 câu. Đoạn dài vẫn bị nhầm từ, còn câu そうですね bị rút thành そうです. Giữ mức 4 giây và tiếp tục để người dùng tự chọn mô hình.

## Tái hiện

Chạy từ thư mục gốc dự án. Node.js 24, playwright-core 1.62.1 và Chromium đã có trong máy đo. Python dùng để tạo mẫu thử và tính sai số. Máy người học không cần Python, Node.js hay dịch vụ nền mới.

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
node tests/youtube_tracks.chrome.cjs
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

Đặt `export M2M_DIR=/đường/dẫn/đến/thư_mục_sáu_tệp` trước khi thử cả thu tab và đọc trước để nhập M2M100 vào hồ sơ tạm. Dùng thư mục `work`, gói `sense` và năm tệp WAV đã chuẩn bị ở trên. Cần FFmpeg có libopus và AAC. Tùy chọn `REQUIRE_TRANSLATION=1` báo lỗi nếu có dòng thiếu tiếng Việt. Đặt thêm `EXPECT_LINES` hoặc `REFERENCES` với bộ bài tập có số dòng hoặc cặp câu tham chiếu đã biết, để phát hiện cả những câu không xuất hiện.

```bash
for i in {6..10}; do echo "file '$work/talk/$i.wav'"; done > "$work/talk.txt"
ffmpeg -f concat -safe 0 -i "$work/talk.txt" -ar 48000 -ac 1 -c:a libopus -b:a 64k \
  -cluster_time_limit 4000 -f webm "$work/talk.webm"
ffmpeg -i "$work/talk.webm" -c:a aac -b:a 64k -movflags +empty_moov+default_base_moof \
  -frag_duration 4000000 -f mp4 "$work/talk.m4a"
for ext in webm m4a; do
  rc=0
  NO_FLASH=1 MAX_LAG_MS=1000 REPORT="$work/auto-$ext.json" BROWSE_MS=10000 REQUIRE_TRANSLATION=1 \
    node tests/youtube_autoplay.chrome.cjs "$sense" "$work/talk.$ext" || rc=$?
  echo "Mã thoát kiểm tra đồng bộ $rc"
  python tests/score_live.py "$work/auto-$ext.json" "$work"/talk/{6..10}.txt
done
```

Bỏ `BROWSE_MS` để mở thẳng video. `MAX_LAG_MS=1000` báo lỗi nếu thiếu bản dịch, hiện trước mốc bắt đầu, sau khi hết câu hoặc trễ từ một giây trở lên. `REPORT` ghi JSON ngay cả khi vượt ngưỡng. `SCREENSHOT=/tmp/caption.png` lưu ảnh khung có bản dịch đầu. Có thể thay đường dẫn tệp âm thanh bằng URL `https://www.youtube.com/watch?v=…` để chạy trực tiếp khi có mạng. Chế độ URL không thay nội dung trang, không nhấn phát, không tự đóng hộp thoại đồng ý và không giả lập dữ liệu âm thanh. Dùng video nói tiếng Nhật trong 35 giây đầu để kiểm tra.

### Kiểm tra thêm với hội thoại điện thoại

Dùng năm tệp mẫu công khai khác của Nexdata. Các số thứ tự này không liên tục. Chỉ đánh giá những câu nghe được trong từng đoạn. Đặt `NO_FLASH=1` để báo lỗi khi có khoảng trống không quá 450 ms giữa hai dòng. Đặt thêm `BROKEN_TRACK=1` để mô phỏng nguồn phụ đề bị từ chối, xác nhận đã thử một lần rồi dùng âm thanh. Kiểm tra số câu, CER và nội dung cùng với độ trễ vì thay đổi cách cắt câu có thể làm thay đổi số dòng.

```bash
mkdir -p "$work/telephone"
source_url=https://raw.githubusercontent.com/Nexdata-AI/513-Hours-Japanese-Conversational-Speech-Data-by-Telephone/39f5746b794bbca3dc0842dac8ebbcc2daa3b53f
for i in 5 11 16 17 19; do
  for ext in wav txt; do
    curl -fLsS "$source_url/0024_001_telephone_$i.$ext" -o "$work/telephone/$i.$ext" || exit 1
  done
  echo "file '$i.wav'"
done > "$work/telephone/list"
ffmpeg -f concat -safe 0 -i "$work/telephone/list" -ar 48000 -ac 1 -c:a libopus -b:a 64k \
  -cluster_time_limit 4000 -f webm "$work/telephone.webm"
REPORT="$work/telephone.json" BROWSE_MS=10000 REQUIRE_TRANSLATION=1 EXPECT_LINES=13 NO_FLASH=1 MAX_LAG_MS=1000 \
  node tests/youtube_autoplay.chrome.cjs "$sense" "$work/telephone.webm"
python tests/score_live.py "$work/telephone.json" "$work"/telephone/{5,11,16,17,19}.txt
```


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
