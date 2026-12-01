# Yêu cầu và phạm vi triển khai

Tên đề tài: **Xây dựng ứng dụng quản lý vé sự kiện bằng NFT trên nền tảng Blockchain**, phục vụ học phần Lập trình Blockchain tại EPU.

## Nghiệp vụ theo tác nhân

| Tác nhân | Nghiệp vụ chính | Các chức năng phân rã đã triển khai |
| --- | --- | --- |
| Attendee | Khám phá và mua vé | Xem/tìm/lọc, chi tiết, kết nối/ngắt ví, kiểm tra mạng, số lượng, exact ETH, receipt, vé của tôi |
| Attendee | Xuất trình vé | Đọc owner/status, ký EIP-712, QR, countdown, sao chép JSON |
| Organizer | Quản lý sự kiện | Tạo on-chain, sửa metadata, xem số liệu, pause/resume, cấp/thu hồi staff, xem giao dịch, rút tiền |
| Admin | Quản lý organizer | Cấp ORGANIZER_ROLE bằng giao dịch, quyền ban đầu trong constructor |
| Staff | Kiểm soát vào cổng | Chọn sự kiện được cấp, camera/manual QR, preflight, gửi giao dịch, đợi receipt, lịch sử |

## Quy tắc nghiệp vụ

- Chỉ ORGANIZER_ROLE tạo sự kiện. Hành vi quản trị từng sự kiện chỉ dành cho địa chỉ organizer tương ứng.
- Ngày giờ hợp lệ: saleStart < saleEnd ≤ eventStart < eventEnd, saleEnd và eventStart ở tương lai khi tạo.
- Supply 1–1.000.000, mỗi giao dịch mua 1–10 vé, không vượt supply, không mua ngoài giờ bán hoặc khi pause.
- Giá và lịch bất biến sau tạo; cho phép cập nhật nội dung hiển thị có xác thực.
- Mỗi NFT có tokenId duy nhất, eventId, owner, metadata URI, trạng thái used và nonce.
- Giao dịch mua phải trả exact ETH. Nếu revert, không có NFT hoặc doanh thu mới.
- Check-in từ 1 giờ trước eventStart đến eventEnd. Pause chỉ dừng bán, không chặn người đã mua vào cổng.
- QR chuẩn mặc định 90 giây, contract không nhận proof còn hiệu lực quá 120 giây. Chữ ký ràng buộc chain/contract.
- Chỉ organizer/staff của sự kiện được check-in, chỉ một lần; nonce tăng sau check-in và mọi transfer từ ví cũ, kể cả transfer trở lại.
- Used NFT bị khóa transfer; chưa dùng có thể chuyển bằng ERC-721. UI không cung cấp thị trường chuyển nhượng.
- Doanh thu tách riêng theo event; chỉ organizer rút, số dư đặt về 0 trước external call.

## Phi chức năng

- Monorepo npm, TypeScript strict, ESM, Hardhat 3, script chạy Windows/PowerShell.
- Tiếng Việt, responsive, trạng thái loading/empty/error, thông báo lỗi ví và giao dịch.
- Nonce đăng nhập một lần, phiên TTL/HttpOnly, validate mọi payload, origin allowlist và rate limit.
- Không private key trong frontend, không tin MongoDB để quyết định quyền sở hữu/vé hợp lệ.
- Test tự động contract, API với DB/EVM thật và UI với EIP-1193 transport dùng giao dịch thật.
- Dữ liệu seed chỉ chạy local development và không tự giả giao dịch thành công.

## Ngoài phạm vi MVP

Refund/cancel, nhiều hạng vé, thị trường resale, email/SMS, lưu IPFS, ví smart account trong UI, indexer đa tiến trình, hosting public và kiểm toán độc lập chưa được xây dựng. Sepolia là tùy chọn cấu hình, không thuộc kết quả đã triển khai trên mạng public.
