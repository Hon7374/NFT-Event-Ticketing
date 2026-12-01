# NFTicket · REVIEW V5 bổ sung check-in bằng ảnh

**Lịch sử.** Số liệu bên dưới thuộc phiên bản ghi trong tiêu đề. [Kết quả và phạm vi V5.1](MASTER_V5_1_FINAL_REPORT.md).

Bản để đọc và chạy khi đánh giá phiên bản có tải/nhập ảnh QR. Fingerprint của 99 tệp mã nguồn, test và cấu hình là `cc8361ae0d4c1935cfddaaee5bfeb045a81eea32f28dcede11b7e1569226e3cb`.

## Cách thử

Buyer vào **Vé của tôi**, chọn vé chưa dùng, ký tạo QR rồi chọn **Tải ảnh QR (PNG)**. Staff chọn đúng sự kiện trong **Check-in**, chọn **Chọn ảnh QR từ máy**, mở ảnh, bấm **Kiểm tra vé**, sau đó xác nhận giao dịch MetaMask. Ảnh giữ hạn của proof gốc; nếu hết hạn, Buyer ký lại và tải ảnh mới. Kết quả đọc ảnh chưa tiêu vé. [Cài đặt và khởi chạy](DEMO_README.md).

## Kết quả mới

Trong checkout riêng: npm ci, production build (gồm compile), typecheck, ESLint và các suite đạt. Contract 32, API 40, frontend 6, preflight 2, release 7, Browser E2E dev 35 và built 35. **157/157** lượt ca theo suite/mode. Bài mới thử PNG vừa tải, lỗi ảnh hỏng và chọn lại ảnh hợp lệ; sau đó đối chiếu payload với proof đã ký. [Ledger và log](evidence/review-v5-qr/commands.json) · [Manifest mã đã thử](evidence/review-v5-qr/source.json).

## Khác biệt và giới hạn

Ba tệp thay đổi so với V5: `apps/web/src/pages/MyTickets.tsx` xuất PNG, `apps/web/src/pages/Checkin.tsx` đọc ảnh, và `scripts/browser-test.ts` kiểm tra cả luồng. Smart Contract, schema, API và dependency trùng byte trong manifest. Báo cáo, benchmark, hồ sơ thiết bị và bằng chứng process trong [báo cáo V5](MASTER_V5_FINAL_REPORT.md) thuộc bản đóng băng trước đó. V5 ghi nhận full dependency audit còn 8 High (gate C HOLD); bản bổ sung không chạy audit mới, process acceptance mới, camera thật hoặc human signoff. Kết quả Browser E2E dùng ví thử tự động. Số liệu release và checksum của ZIP mới nằm trong verification JSON bên ngoài.

[Bộ tài liệu bảo vệ](defense/DEFENSE_OVERVIEW.md) · [Checklist thiết bị thật](MANUAL_V5.md).
