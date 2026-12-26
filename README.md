# 🏯 ZYNO Nihon - Free Japanese Immersion & Furigana Assistant

<p align="center">
  <img src="icons/icon128.png" alt="ZYNO Nihon Logo" width="128" height="128" />
</p>

<p align="center">
  <strong>Trợ lý đắm chìm tiếng Nhật, phiên âm Furigana &amp; SRS Flashcards thế hệ mới — 100% Miễn phí, không quảng cáo, vận hành cục bộ bảo vệ quyền riêng tư tuyệt đối.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Manifest-V3-success?style=flat-square&logo=googlechrome" alt="Manifest V3" />
  <img src="https://img.shields.io/badge/Engine-Zyno%20Nihon%202026-blue?style=flat-square" alt="Engine" />
  <img src="https://img.shields.io/badge/Language-Ti%E1%BA%BFng%20Vi%E1%BB%87t%20%7C%20English%20%7C%20%E6%97%A5%E6%9C%AC%E8%AA%9E-emerald?style=flat-square" alt="i18n" />
  <img src="https://img.shields.io/badge/License-100%25%20Free%20%26%20Open-teal?style=flat-square" alt="License" />
  <img src="https://img.shields.io/badge/Privacy-Local--First%20Zero--Telemetry-purple?style=flat-square" alt="Privacy" />
  <img src="https://img.shields.io/badge/Status-Production%20Ready-brightgreen?style=flat-square" alt="Status" />
</p>

---

## 📌 1. Giới Thiệu (Overview)

**ZYNO Nihon** là tiện ích mở rộng trình duyệt (Chromium Extension) chuẩn **Manifest V3**, trực thuộc hệ sinh thái sản phẩm công nghệ **ZYNO** (*"Technology, Made Simpler."*). Tiện ích biến toàn bộ internet thành không gian đắm chìm tiếng Nhật hoàn hảo cho người học từ sơ cấp N5 đến cao cấp N1, kỹ sư IT / BrSE và người đi làm.

Khác biệt hoàn toàn với các phần mềm thương mại đắt đỏ (như *Mazii* thu phí 1 triệu đồng hay *Migaku/Language Reactor* thu 6$ - 10$/tháng), **ZYNO Nihon mở khóa 100% tính năng cao cấp hoàn toàn MIỄN PHÍ vĩnh viễn, không quảng cáo, không khóa tính năng và không thu thập dữ liệu người dùng**.

---

## 🌟 2. Ma Trận Tính Năng Đột Phá (Feature Matrix)

### Tra từ và dịch câu với Alt + S

- Nhập từ bằng Kanji, kana, romaji hoặc nghĩa tiếng Việt. Thử `食べました` để xem cách đọc và dạng gốc `食べる`, hoặc `はし` để xem các từ đồng âm. Nhập một chữ như `涼` để xem âm Hán Việt, On và Kun.
- Nhập câu ngắn như `北海道は大阪より涼しいです` để xem bản dịch “Hokkaido mát hơn Osaka” và các từ theo thứ tự trong câu. Một số câu so sánh khẳng định được xử lý ngay trên máy. Gợi ý chính tả chỉ thay đổi câu khi bạn chọn.
- **Ngoại tuyến** tra 358.558 mục từ Nhật–Việt được đóng gói sẵn, trong đó 344.460 có cách đọc. Có thể gõ `冷蔵庫`, `れいぞうこ`, `reizouko`, “tủ lạnh” hoặc “tu lanh”. Nghĩa từ [Bunchaway](https://github.com/bunchaway/tu-dien-nhat-viet), cách đọc và từ loại từ [JMdict](https://www.edrdg.org/edrdg/licence.html). Xem [nguồn, giấy phép và cách tạo lại dữ liệu](data/javi/NOTICE.md).
- Để dịch cả câu khi mất mạng, khi còn mạng vào **Phụ đề âm thanh → Trong trình duyệt → Trên máy → Tải gói dịch Chrome** và chờ tải xong. Bấm **Alt + S → Ngoại tuyến**. Nếu chưa có gói, các cụm từ, mẫu so sánh và phân tích từ vựng tại chỗ vẫn hoạt động. Tiện ích không ghép các nghĩa rời thành một bản dịch giả định.
- Chế độ **Dịch trực tuyến** gửi văn bản đến Google Translate. Các chế độ tra cứu thông thường vẫn có thể dùng mạng khi thiếu kết quả. Tắt dự phòng trực tuyến trong cài đặt nếu chỉ muốn tra trên máy khi rê chuột. Phụ đề âm thanh có cấu hình dịch riêng.

### Phụ đề âm thanh Nhật ⇄ Việt

**ZYNO Local 2.3.1 · Nhật → Việt trên CPU**. Nếu cần giảm trễ câu đầu hoặc thử lọc nhạc nền, mở thư mục dự án và chạy `python backend/start.py --install` với Python 3.11 hoặc 3.12. Lần đầu tải khoảng 1,77 GB dữ liệu mô hình. Chờ báo sẵn sàng và giữ cửa sổ lệnh mở. Dừng phụ đề, vào **Trong trình duyệt → Mô hình → ZYNO Local · Tự lọc nhạc · Nhật → Việt**. Nếu nâng cấp từ 2.3.0, dừng backend cũ rồi chạy lại lệnh cài một lần để thêm CED Tiny, tải khoảng 28 MB. Có thể chọn **Luôn lọc nhạc** hoặc **Không lọc** để đối chiếu. Các lần sau bỏ `--install`. Chế độ chạy hoàn toàn trong Chrome vẫn dùng được độc lập. [Hướng dẫn cài, quyền riêng tư và kết quả thử](docs/local-backend.md).

**Nghe tiếng Nhật trên CPU khi không truy cập được Hugging Face** — Dừng phụ đề rồi mở **Trong trình duyệt → Nhập hoặc xóa gói nghe ngoại tuyến**. Chọn SenseVoice, tải gói từ liên kết trong trang, giải nén rồi nhập cùng lúc `model.int8.onnx` và `tokens.txt`. Chọn **SenseVoice · Chỉ tiếng Nhật · CPU** và **Mẫu câu Nhật → Việt** để luyện câu cơ bản. Chế độ này không tải bộ dịch. Với hội thoại tự do, chọn **Trên máy · Tự động** và bật **Dịch**. Nếu không có gói Chrome, mở **Cài bộ dịch M2M100 → Tải và lưu gói dịch**. Giữ trang cài đặt mở cho tới khi báo đã lưu rồi bật lại phụ đề. Sáu tệp dữ liệu từ GitHub (khoảng 640 MB) được kiểm tra SHA-256 trước khi lưu trong trình duyệt. Có thể tải từng tệp và nhập cùng lúc nếu trình duyệt không tải tự động được. [Kết quả thử trên Chrome](docs/live-audio.md) cho thấy 27/27 câu bài tập dưới một giây, còn hội thoại tự do vẫn thiếu nhiều bản dịch khi chưa có bộ dịch máy.

1. Trong popup, mở **Phụ đề âm thanh** và chọn **Trong trình duyệt**. Cài đặt mới dùng chế độ này. Nếu đã lưu cấu hình máy chủ, bạn có thể chuyển qua lại khi đã dừng thu âm.
2. Chọn chiều dịch và **Trên máy · Tự động**. Nếu thấy nút **Tải gói dịch Chrome**, bấm và giữ popup mở đến khi tải xong. Nếu Chrome Translator chưa sẵn sàng, tiện ích tự tải M2M100 từ Hugging Face khi phát hiện âm thanh hoặc cần dịch phụ đề (khoảng 640 MB dùng chung cho cả hai chiều). Nếu muốn chuẩn bị khi video còn tạm dừng, chọn **Nạp bộ dịch ngay khi bật nghe trực tiếp** trước khi bật phụ đề. Tùy chọn này mặc định tắt. Bạn có thể đóng popup trong lúc tải M2M100. Mô hình được lưu vào bộ nhớ đệm để dùng lại khi không có mạng.
3. Trên YouTube, giữ **Tự chọn phụ đề và quét nền trên YouTube** và **Tự bật khi mở video YouTube** ở trạng thái bật. Chọn **Dịch** rồi mở video như bình thường. Với dữ liệu tương thích, phụ đề tự xuất hiện mà không cần bấm **Alt+L**, tạm dừng hay bấm **Quét nền**. Nhấn **Alt+L** để tắt trên video hiện tại. Tắt **Tự bật khi mở video YouTube** nếu muốn tự chọn thời điểm bật cho mọi video.
4. Muốn chuyển phụ đề sang video ở tab khác, nhấn **Alt+L** trên tab đó hoặc chọn **Chuyển phụ đề sang tab này** trong popup. Tiện ích chỉ thu âm một tab mỗi lần.

**Đọc âm thanh trong khi xem video**

1. Chế độ tự bật áp dụng cho tab đang xem tại `youtube.com/watch` với **Trong trình duyệt** và **Trên máy · Tự động** hoặc **Mẫu câu Nhật → Việt**. Tiện ích chờ qua quảng cáo, ưu tiên phụ đề có mốc thời gian rồi tự đọc trước âm thanh đã nạp. Chế độ này không xin luồng thu âm tab, không đổi âm lượng, tốc độ hay vị trí phát.
2. Trên YouTube, tiện ích giữ trong RAM tối đa 2 MiB gói âm thanh WebM/Opus hoặc MP4/AAC phân mảnh cho mỗi luồng. Chỉ khi quét, tiện ích mới giải mã các gói này. Nếu đã chọn và nhập SenseVoice, tiện ích có thể nạp sẵn mô hình trên trang chủ, trang kết quả tìm kiếm hoặc trang xem video. Mô hình chờ tối đa 90 giây nếu chưa có phiên sử dụng.
3. Phụ đề hiện theo đồng hồ video. Mỗi lần quét theo dõi tối đa 60 phút. Khi mở thẳng video, mô hình chưa sẵn sàng, tua nhanh hoặc mạng chậm, có thể trễ hoặc thiếu câu đầu. Với đoạn mở đầu còn trong bộ đệm, khung đánh dấu **Câu đến muộn** hoặc lưu vào lịch sử nếu đã có câu mới. Bấm **Nghe lại** để nghe đúng vị trí. Nếu không thấy khung, hãy thử **Alt+L** để nghe trực tiếp. Phiên thu âm trực tiếp cần thao tác của bạn. Livestream và nội dung được bảo vệ không hỗ trợ quét nền. Ngoài YouTube, có thể bấm **Quét nền** với tệp Blob cùng nguồn dài tối đa 10 phút và tối đa 32 MiB.
4. Khi quét xong, văn bản và mốc thời gian được giữ trong bộ nhớ trang cho cùng video. Bấm **Xóa bản quét** để bỏ kết quả. Tải lại hoặc đóng trang sẽ mất bản quét.

**Lỗi `Error starting tab capture`** — Sau khi cập nhật, bấm tải lại tiện ích tại `chrome://extensions` và tải lại cả tab YouTube để mã theo dõi âm thanh chạy từ lúc mở trang. Trên video tương thích, nút bật trong popup cũng dùng dữ liệu video. Khi cần thu trực tiếp, Chrome sẽ được yêu cầu cấp một mã luồng mới nếu khởi động thất bại. Nếu vẫn lỗi, dừng tiện ích khác đang thu cùng tab rồi thử lại.

[Xem kết quả thử và các giới hạn của chế độ tự bật](docs/live-audio.md#tự-bật-trên-youtube)

**Giảm trễ câu đầu trong 2.2.4** — Nếu đã cài SenseVoice, chọn **SenseVoice · Chỉ tiếng Nhật · CPU**, **Trên máy · Tự động** và bật hai tùy chọn tự động của YouTube. Bật thêm **Nạp sẵn SenseVoice khi mở Chrome** nếu chấp nhận dùng thêm RAM. Tiện ích chuẩn bị các gói đã cài ngay khi bật tùy chọn và khi Chrome khởi động, giữ chờ tối đa 10 phút, không thu âm trong lúc chờ. Popup báo riêng trạng thái nạp bộ nghe và bộ dịch. Khi đổi video tự động, tiện ích có thể dùng lại mô hình đang rảnh. Câu đầu vẫn có thể trễ hơn một giây khi mô hình chưa nạp xong hoặc khi M2M100 phải dịch câu tự do. Rê chuột lên dòng thông tin dưới phụ đề để xem độ trễ theo mốc câu trong video.

**Video có phụ đề** — Tiện ích tự tìm phụ đề Nhật và Việt mà trình phát YouTube cung cấp. Nhìn thanh trạng thái để phân biệt **YouTube · CC gốc**, **YouTube · CC tự động** và nhận dạng âm thanh. Khi có bản Việt gốc khớp thời gian, tiện ích ưu tiên dùng bản đó. Nếu không lấy được đường phụ đề, có thể mở **Hiện bản chép lời** trong mô tả video để ưu tiên lời gốc thay cho nhận dạng âm thanh.

Trong **Phụ đề âm thanh**, bật **Cho phép dùng phụ đề Việt tự dịch của YouTube** nếu muốn dùng thêm nguồn này. Tùy chọn mặc định tắt. Khi bật và video hỗ trợ, tiện ích yêu cầu chính YouTube cung cấp bản dịch phụ đề Nhật của video. Không tải lên bản ghi âm hoặc văn bản do tiện ích nhận diện. Nếu muốn dịch hoàn toàn trên máy, để tùy chọn này tắt và chọn **Trên máy · Tự động**.

**Đồng bộ.** Khi đọc được bản chép lời hoặc phụ đề HTML5 có mốc thời gian, khung hiện **Đọc trước · 15 giây**. Nếu video có hai đường phụ đề HTML5 Nhật và Việt, tiện ích ghép các câu có mốc thời gian trùng khớp và chỉ dịch phần còn thiếu. Khi dịch chậm, tiện ích ưu tiên câu có thể hiển thị kịp trong 15 giây sắp tới. Chế độ dịch trực tuyến sẽ gửi cả phần văn bản cần dịch trước cho dịch vụ đã chọn.

**Học theo câu** — Rê chuột lên từ để xem cách đọc và nghĩa theo ngữ cảnh. Với câu có mốc thời gian, bấm **↺ Nghe lại** trong khung hoặc lịch sử để phát từ đầu câu bằng giọng gốc. Bản dịch về muộn được cập nhật trong lịch sử mà không thay thế câu đang phát.

**Livestream và video không đọc trước được** — Tắt **Tự chọn phụ đề và quét nền trên YouTube** để nghe trực tiếp. SenseVoice thường chờ 220–540 ms im lặng tùy độ dài lời nói. Whisper trong trình duyệt thường chốt câu sau khoảng 180 ms im lặng khi đã nghe đủ 450 ms và hàng chờ trống. Đoạn ngắn có thể cần 300 ms. Khi nói liên tục, tiện ích bắt đầu với đoạn 2,4 giây, giảm xuống 1,8 giây sau hai lượt nhận diện nhanh hoặc tăng nếu máy chậm. Đây là thời gian gom âm thanh, chưa gồm nhận diện và dịch.

Bản gốc hiện trước. Khi M2M100 đang dịch, dấu **…** đánh dấu phần dịch tạm. Lịch sử chỉ lưu câu gốc và bản dịch cuối. Nếu máy xử lý chậm, một số câu có thể chỉ có bản gốc. **Trễ từ cuối đoạn** tính từ khung âm thanh có tiếng cuối cùng đến lúc cập nhật phụ đề. Rê chuột vào dòng thông số để xem thời gian chờ và dịch.

Khung phụ đề mặc định nằm giữa phần dưới của video. Kéo thanh trên để đổi vị trí riêng cho từng trình phát trong trang hiện tại. Nhấp đúp vào khoảng trống trên thanh để đặt lại vị trí. Nếu tải gói dịch bị gián đoạn do mạng, tiện ích sẽ thử lại một lần khi có lời thoại sau 15 giây và mạng đã kết nối.

**Chọn mô hình khi đã dừng phụ đề** — Tiny chuẩn và Base chuẩn giữ chế độ tự động ưu tiên WebGPU, thử lại bằng CPU nếu GPU lỗi. Trên CPU, có thể thử **Base nhanh** để cân bằng tốc độ và chất lượng hoặc **Tiny nhanh** nếu máy yếu. Hai chế độ thử nghiệm này dùng Whisper INT8 với cửa sổ theo độ dài câu, tải riêng khoảng 162 MB và 104 MB tương ứng. Nếu nạp hoặc chạy không thành công, tiện ích thử mô hình chuẩn cùng kích thước trên CPU. Chọn chiều dịch cố định khi biết ngôn ngữ. Khi máy xử lý chậm, các đoạn cũ trong hàng chờ có thể bị bỏ qua để theo kịp video.

Whisper tải dữ liệu mô hình từ Hugging Face lần đầu theo từng mô hình và thiết bị xử lý. Sau đó tiện ích dùng bộ nhớ đệm của Chrome. Việc xóa bộ nhớ đệm hoặc chuyển giữa GPU và CPU có thể cần tải lại. Ở chế độ trình duyệt, âm thanh chỉ được xử lý trên máy. Dịch trực tuyến gửi văn bản cho Google hoặc nhà cung cấp AI đã chọn. Chế độ máy chủ gửi âm thanh cho endpoint do bạn cấu hình.

Thư viện trong `offscreen/vendor` gồm Transformers.js 4.3.2 và ONNX Runtime Web 1.31.0-dev.20260914-8d85527a0. Hai import `onnxruntime-web/webgpu` và `onnxruntime-common` trong bản web của Transformers.js cùng trỏ tới `./ort.webgpu.min.mjs`. Giữ các tệp JS, MJS, WASM và giấy phép cùng nhau khi đóng gói tiện ích.

Xem [báo cáo độ trễ và kịch bản kiểm thử](docs/live-audio.md) để biết phạm vi đã đo và các giới hạn.

### Bảng tính năng

| Nhóm Tính Năng | Chi Tiết Trải Nghiệm | Mazii / Yomitan | Migaku / LR | **ZYNO Nihon** |
| :--- | :--- | :---: | :---: | :---: |
| **Chi Phí Bản Quyền** | Phí sử dụng hàng tháng hoặc trọn đời | 700k - 1tr | 150k - 250k/tháng | **100% MIỄN PHÍ VĨNH VIỄN** |
| **Quảng Cáo Rác** | Quảng cáo banner chèn đè trang web | ⚠️ Rất nhiều | Không | **Tuyệt đối KHÔNG quảng cáo** |
| **Tra từ Furigana tức thì** | Rê chuột hiển thị Furigana, Romaji, Hán-Việt & nghĩa | ✅ Có | ⚠️ Chỉ video | **✅ Siêu tốc (< 5ms)** |
| **Bóc tách nét vẽ Kanji SVG** | Mô phỏng hoạt ảnh thứ tự nét vẽ động chữ Hán | ⚠️ Rối mắt | ❌ Không | **✅ Đầy đủ hoạt ảnh SVG** |
| **Phụ đề YouTube & Netflix** | Tra từ trực tiếp trên từng câu phụ đề tiếng Nhật | ❌ Không | ✅ Phải trả phí | **✅ Miễn phí toàn bộ** |
| **Luyện Shadowing & Auto-pause** | Tự động dừng cuối câu để luyện nói nhại theo giọng diễn viên | ❌ Không | ✅ Phải trả phí | **✅ Phím tắt A / S / D mượt mà** |
| **Xuất thẻ Anki 1-Click** | Tự động cắt Audio MP3 & Chụp ảnh ngữ cảnh vào AnkiConnect | ❌ Xuất thô | ✅ Thu phí 10$/th | **✅ 1-Click Tự động 100%** |
| **Flashcards SRS SuperMemo** | Thuật toán SM-2 lặp lại ngắt quãng với 5 hộp Leitner | ⚠️ Cơ bản | ⚠️ Cần Anki | **✅ Sổ tay toàn màn hình** |
| **Tra cứu nhanh Spotlight** | Phím tắt `Alt+S` mở thanh tìm kiếm tức thì mọi nơi | ⚠️ Hạn chế | ❌ Không | **✅ Mở mọi lúc kể cả khi tắt tiện ích** |
| **Trợ lý AI bóc tách Dokkai** | Tích hợp AI (Gemini/OpenAI/Claude) giải thích ngữ pháp | ⚠️ Khóa câu hỏi | ❌ Không | **✅ Hỗ trợ BYOK không giới hạn** |
| **Quyền riêng tư (Privacy)** | Thu thập lịch sử duyệt web và hành vi người dùng | ⚠️ Theo dõi | ⚠️ Cloud data | **🛡️ Local-First 100% bảo mật** |

---

## 🏗️ 3. Kiến Trúc Kỹ Thuật (Architecture & Engineering)

ZYNO Nihon áp dụng kiến trúc phân tầng độc lập (**Layered Sandbox Architecture**):

```mermaid
flowchart TD
    subgraph HostPage["Trang Web Đang Mở (Host Webpage: NHK, Wikipedia, YouTube, Netflix...)"]
        DOM["DOM & Text Nodes"]
        MouseEvents["Sự kiện Chuột & Bàn phím (MouseMove, KeyDown)"]
        VideoSubs["Phụ đề Video (.ytp-caption-segment, .player-timedtext)"]
    end

    subgraph ContentLayer["Lớp Content Scripts (Sandboxed Isolated World)"]
        CS["content.js (Bộ điều khiển chính)"]
        QS["quick_search.js (Thanh tra cứu Spotlight Alt+S)"]
        SUB["subtitles.js (Điều khiển phụ đề & Tua câu 3.5s)"]
        ENG["engine.js (Thuật toán de-inflection & phân tích từ)"]
        ROMAJI["romaji.js (Chuyển đổi Kana ⇄ Romaji)"]
    end

    subgraph ShadowDOM["Giao diện Shadow DOM (Cô lập 100% CSS chống vỡ layout)"]
        Tooltip["Tooltip Popup Card (Furigana, Romaji, Hán-Việt, Nghĩa)"]
        KanjiModal["Modal Thứ tự nét vẽ Kanji SVG"]
        QuickSearchUI["Giao diện Tra từ nhanh Spotlight"]
    end

    subgraph DataLayer["Lớp Dữ liệu & Từ điển Ngoại tuyến (Offline 100%)"]
        DICT["dictionary.js (Từ điển cơ sở & 109 quy tắc chia động từ)"]
        KANJI["kanji_hanviet.js (Kho âm Hán Việt & Bộ thủ)"]
        STROKES["kanji_strokes.js (Cơ sở dữ liệu nét vẽ Kanji)"]
        GRAMMAR["grammar_rules.js (Quy tắc ngữ pháp JLPT N5 - N1)"]
    end

    HostPage --> MouseEvents & VideoSubs
    MouseEvents & VideoSubs --> CS & SUB
    CS --> ENG --> DICT & KANJI & STROKES & GRAMMAR
    CS --> Tooltip & KanjiModal
    QS --> QuickSearchUI
```

### 3.1. Cô Lập Giao Diện Bằng Shadow DOM
Toàn bộ Tooltip hiển thị khi rê chuột, bảng tra cứu Spotlight `Alt+S` và Modal nét vẽ Kanji được đóng gói bên trong **Shadow DOM (`mode: "closed"`)**. Điều này đảm bảo:
- CSS của trang web đích (dù là Tailwind, Bootstrap hay CSS phức tạp) không bao giờ làm vỡ layout của tiện ích.
- CSS Dark Glassmorphism của ZYNO Nihon không làm ảnh hưởng đến thẩm mỹ của website người dùng đang xem.

### 3.2. Động Cơ Phân Tích De-inflection 109 Quy Tắc
Engine phân tích hình thái học tiếng Nhật nhận diện chính xác các dạng chia động từ / tính từ phức tạp:
- Thể bị động (`〜られる`), sai khiến (`〜させる`), bị động sai khiến (`〜させられる`).
- Thể giả định (`〜ば`, `〜たら`), thể khả năng (`〜える`), thể điều kiện và dạng lịch sự (`〜ます / 〜ません`).

### 3.3. Thuật Toán SRS SuperMemo SM-2
Sổ tay từ vựng tích hợp thuật toán khoa học **SuperMemo SM-2**:
- Tính toán hệ số ghi nhớ (**Ease Factor**), số lần lặp lại (**Repetition**) và khoảng cách ngày ôn tập tiếp theo (**Interval**).
- Tự động phân loại từ vựng thành 5 hộp ghi nhớ Leitner: *Mới học &rarr; Đang nhớ &rarr; Thuộc lòng &rarr; Thành thạo*.

---

## ⌨️ 4. Bảng Phím Tắt Thao Tác Nhanh (Keyboard Shortcuts)

| Phím Tắt | Chức Năng | Ghi Chú |
| :---: | :--- | :--- |
| **`Alt + J`** | **Bật / Tắt nhanh chế độ rê chuột tra từ** | Dễ dàng bật khi cần đọc báo, tắt khi cần lướt web thông thường |
| **`Alt + S`** | **Mở thanh tra cứu nhanh (Quick Search)** | Mở thanh Spotlight tìm kiếm song ngữ Nhật ⇄ Việt tức thì |
| **`S`** | **Nghe phát âm từ vựng** | Phát âm chuẩn giọng người Nhật (Haruka, Ayumi, Ichiro) |
| **`P`** | **Ghim / Mở ghim Tooltip** | Cố định thẻ hiển thị trên màn hình để thoải mái đọc câu ví dụ |
| **`W`** | **Lưu từ vào Sổ tay Flashcards** | Lưu từ tức thì vào bộ thẻ đang kích hoạt để ôn tập SRS |
| **`E`** | **1-Click xuất sang Anki Desktop** | Tự động cắt Audio MP3 & Screenshot ngữ cảnh đẩy vào Anki |
| **`C`** | **Sao chép từ vựng vào Clipboard** | Copy nhanh từ tiếng Nhật hoặc click trực tiếp vào chữ |
| **`Esc`** | **Đóng nhanh Tooltip / Modal** | Đóng ngay popup đang hiển thị |
| **`A`** | **Tua lại 3.5 giây trên YouTube/Netflix** | Nghe lại ngay câu thoại vừa phát trong video để luyện Shadowing |

---

## 📁 5. Cấu Trúc Thư Mục Dự Án (Project Structure)

```text
JP/
├── manifest.json                  # Cấu hình Manifest V3 của ZYNO Nihon
├── constant.js                    # Hằng số cấu hình ZynoNihonConstants & Storage Keys
├── README.md                      # Tài liệu kỹ thuật chi tiết
├── CHROME_STORE_LISTING.md        # Bản mô tả ASO đưa lên Chrome Web Store
├── background.js                  # Background Service Worker quản lý commands & audio
├── content/
│   ├── content.js                 # Content script điều phối & Shadow DOM
│   ├── engine.js                  # Bộ phân tích de-inflection từ vựng
│   ├── subtitles.js               # Bắt phụ đề YouTube & Netflix, auto-pause
│   ├── quick_search.js            # Thanh tra cứu Spotlight Alt+S
│   ├── romaji.js                  # Chuyển đổi Kana ⇄ Romaji hai chiều
│   └── tooltip.css                # Style Dark Glassmorphism cô lập
├── data/
│   ├── dictionary.js              # Từ điển cơ sở & quy tắc de-inflection
│   ├── dictionary_expanded.js     # Từ điển mở rộng chuyên ngành
│   ├── kanji_hanviet.js           # Bảng tra cứu âm Hán-Việt & bộ thủ
│   └── grammar_rules.js           # Quy tắc cấu trúc ngữ pháp JLPT
├── utils/
│   ├── helpers.js                 # Utility format & sanitize
│   ├── storage.js                 # Chrome storage wrapper & SRS SuperMemo SM-2
│   ├── audio.js                   # TTS phát âm giọng Nhật bản xứ
│   ├── anki.js                    # Kết nối AnkiConnect Desktop (localhost:8765)
│   ├── kanji_strokes.js           # Bộ vẽ nét chữ Hán SVG động
│   ├── ai_service.js              # Bộ kết nối AI (Gemini / OpenAI / Claude)
│   └── feedback_service.js        # Gửi báo lỗi & từ điển cá nhân tự sửa
├── popup/
│   ├── popup.html                 # Giao diện Popup HUD cài đặt tiện ích
│   ├── popup.css                  # Style Dark Glassmorphism chuẩn ZYNO
│   └── popup.js                   # Logic điều khiển cài đặt & Sổ từ nhanh
├── flashcards.html                # Ứng dụng Sổ tay & Flashcards SRS toàn màn hình
├── flashcards.css
├── flashcards.js
├── icons/                         # Bộ icon chuẩn (16, 32, 48, 128, 256)
├── logo/                          # Logo gốc độ phân giải cao
└── store_assets/                  # Bộ ảnh quảng bá Chrome Web Store (Promo & Screenshots)
    ├── small_promo_440x280.png
    ├── marquee_promo_1400x560.png
    ├── screenshot1_furigana_hover_1280x800.png
    ├── screenshot2_video_immersion_1280x800.png
    ├── screenshot3_anki_export_1280x800.png
    ├── screenshot4_srs_flashcards_1280x800.png
    └── screenshot5_ai_grammar_1280x800.png
```

---

## 🚀 6. Hướng Dẫn Cài Đặt (Installation Guide)

### Cài đặt chạy thử nghiệm trực tiếp (Developer Mode)
1. Tải về hoặc clone repository về máy tính:
   ```bash
   git clone https://github.com/lexuantruong/JP.git
   ```
2. Mở trình duyệt Chromium (Google Chrome, Microsoft Edge, Brave, Cốc Cốc) và truy cập:
   * **Chrome / Brave:** `chrome://extensions`
   * **Edge:** `edge://extensions`
3. Gạt bật công tắc **Developer mode (Chế độ cho nhà phát triển)** ở góc trên cùng bên phải.
4. Nhấn nút **Load unpacked (Tải tiện ích đã giải nén)**.
5. Chọn thư mục dự án `JP`.
6. Biểu tượng **ZYNO Nihon** (Cổng Torii + Ký tự 'N' 3D) sẽ xuất hiện trên thanh công cụ của bạn!

---

## 🛡️ 7. Cam Kết Bảo Mật Cục Bộ (Local-First Privacy Stance)

Hệ sinh thái ZYNO tuân thủ nghiêm ngặt nguyên tắc **Zero-Telemetry**:
- **100% Ngoại tuyến (Offline):** Toàn bộ dữ liệu từ điển, giải nghĩa, nét vẽ Kanji được nạp trực tiếp trong tiện ích. Không yêu cầu mạng internet cho các tác vụ tra cứu cơ bản.
- **Không gửi dữ liệu duyệt web ra ngoài:** Lịch sử tra từ, bài báo bạn đọc, video bạn xem hoàn toàn nằm lại trên máy tính của bạn (`chrome.storage.local`).
- **Bảo mật khóa AI cá nhân (BYOK):** Khi bạn kết nối Google Gemini API Key hoặc OpenAI Key, khóa được lưu trữ cục bộ và gửi trực tiếp tới máy chủ chính thức của nhà cung cấp, tuyệt đối không đi qua bất kỳ máy chủ trung gian nào.

---

## 📬 8. Liên Hệ & Đóng Góp Ý Kiến (Support & Community)

Mọi ý kiến đóng góp, báo lỗi từ điển hoặc đề xuất tính năng mới xin vui lòng liên hệ:
* 🌐 Cổng thông tin hệ sinh thái: **[https://zyno.top](https://zyno.top)**
* 📧 Email hỗ trợ: **lexuantruong098@gmail.com**
* 🐙 Quản lý mã nguồn & Báo lỗi: [GitHub Issues](https://github.com/lexuantruong/JP/issues)

---

<p align="center">
  Phát triển với trọn vẹn tâm huyết bởi cộng đồng người học tiếng Nhật • <strong>Hệ sinh thái ZYNO</strong>
</p>
