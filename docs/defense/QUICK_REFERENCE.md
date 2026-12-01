# Bản đồ đọc mã nguồn

## V5.1 · QR ảnh và camera

Đọc MyTickets.tsx (downloadQr), lib/qrImage.ts (inspectHeader, decodeQrImage), components/QrCamera.tsx (CameraScanner), Checkin.tsx (invalidate, verify, checkin) và scripts/qr-browser.ts trước khi lần theo receipt trong browser-test.ts.


| Bước | Tệp và điểm vào | Kiểm tra đầu ra |
|---|---|---|
| 1 Kiến trúc | apps/web/src/App.tsx, apps/api/src/app.ts createApp | UI, router và chain |
| 2 Contract | packages/contracts/contracts/EventTicketNFT.sol | role và dữ liệu theo event |
| 3 Xác thực | controllers/auth.ts → authController.verify | session theo scope |
| 4 Tạo event | CreateEvent.tsx → createEvent → controllers/events.ts | draft liên kết receipt |
| 5 Mua vé | EventDetail.tsx → buyTicket | sold, totalPaid |
| 6 Sở hữu | getTicketStatus và ownerOf | owner, used, nonce |
| 7 QR | MyTickets.tsx, packages/shared/src/index.ts | domain, deadline |
| 8 Check-in | Checkin.tsx → checkinController.verify → checkInWithProof | TicketCheckedIn |
| 9 Indexer | apps/api/src/services/indexer.ts → sync/run | block range, cursor |
| 10 Mongo | apps/api/src/models/index.ts → initModels | compound unique indexes |
| 11 Giao dịch | apps/web/src/hooks/useTransaction.ts → run | receipt, replacement, generation |
| 12 Shutdown | apps/api/src/server.ts → createShutdown | drain, disconnect, deadline |
| 13 Test | package.json → npm test; scripts/browser-test.ts | kết quả theo suite và mode |
| 14 Release | scripts/release.py → extract_verified | CRC, file size và SHA sau giải nén |

Đọc [báo cáo V5](../MASTER_V5_FINAL_REPORT.md) đầu tiên. Dùng SHA256SUMS-V5.txt ngoài ZIP để đối chiếu bằng Get-FileHash. Với REVIEW, manifest mỗi tệp nằm ở gốc ZIP. Trong bản DEMO, README.md gồm thứ tự npm ci, build, mongo, chain, deploy, dev, demo:check và seed. Công cụ đóng gói lịch sử trong scripts giữ nguyên để tái lập V4.
