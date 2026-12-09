# Financial Governance V6.3

V4 dùng ETH giả lập trên Hardhat Local 31337. Deployment riêng bao gồm contract vé, Safe singleton/factory và Safe proxy. Bản Safe 1.5.0 được khóa trong package lock. Safe giữ quyền phân xử, còn ETH và sổ nghĩa vụ nằm trong contract vé.

## Chuyển trạng thái

| Từ → đến | Actor | Điều kiện | Hệ quả và log |
|---|---|---|---|
| Upcoming → Sale Open → Sale Closed → Ongoing | Đồng hồ chain | Theo lịch chốt khi tạo event | Vé mua được mint và ETH vào escrow qua `TicketPurchased`. |
| Trước admission → Cancelled | Organizer của event | Trước giờ mở check-in, event chưa quyết toán | Khóa vé và bán, cho chủ từng vé claim giá gốc. `EventCancelled`. |
| Ongoing → Dispute Window | Đồng hồ chain | Từ `eventEnd` | Chốt chủ NFT, bảo toàn escrow trong 72 giờ. |
| Dispute Window → Disputed | Chủ vé đã trả tiền | Trong cửa sổ, đúng NFT/event và một lần mỗi vé | `DisputeFiled` chỉ chứa hash. Một event có thể nhận nhiều bằng chứng. |
| Dispute Window → Settlement Available | Đồng hồ chain | Hết 72 giờ, không có khiếu nại | Ai cũng có thể finalize và mở quyền rút cho organizer. |
| Disputed → Resolved / Refund Available | Safe 2/3 | Hết 72 giờ, còn trong 14 ngày, đúng event, organizer ngoài Safe | Một quyết định cho event, thiết lập reserve. `DecisionRecorded`, `DisputeResolved`, `EventFinalized`. |
| Disputed → Refund Available | Bất kỳ ví test | Tại hoặc sau deadline phân xử | Hoàn 100% theo giá mua gốc. `DisputeResolved` với `timedOut=true`. |
| Refund Available → Finalized | Chủ NFT / Organizer | Owner claim phần mình, organizer rút phần được phép | `TicketRefunded` hoặc `RevenueWithdrawn`. |

Các lệnh sai quyền, sai trạng thái hoặc sai thời hạn revert. Vé đã check-in vẫn được khiếu nại. Transfer hết hiệu lực từ `eventEnd` và transfer hợp lệ trước cutoff tăng nonce QR.

## Sổ nghĩa vụ

Giá mỗi vé cố định theo event. Mức hoàn của một vé là `floor(giá × bps / 10000)`. Reserve bằng số vé đã bán nhân mức hoàn mỗi vé. Phần dư do làm tròn nằm trong phần doanh thu sau quyết toán. Chủ vé claim một lần qua giao dịch riêng. Khoản reserve chưa claim không hết hạn. Khi nhận ETH thất bại, giao dịch revert và nghĩa vụ hoàn vẫn còn. ETH vào contract ngoài nghiệp vụ không tạo doanh thu.

`totalLiability = Σ(escrow + withdrawable)`. Escrow gồm reserve sau quyết toán. Reconciliation đọc ở cùng block, kiểm tra block hash và báo mismatch nếu số dư nhỏ hơn liability hoặc tổng nghĩa vụ sự kiện lệch.

## API và dữ liệu

- `GET /api/events/:id/governance` trả trạng thái, thời hạn, số khiếu nại và hash quyết định từ chain.
- `POST /api/events/:id/governance/evidence/:tokenId` lưu nội dung từ chủ vé trong cửa sổ đang mở. Ảnh PNG, JPEG và WebP tối đa 512 KiB. Tên file khách gửi không được lưu. Nội dung, loại ảnh, byte ảnh và salt được ràng buộc vào commitment.
- `GET /api/events/:id/governance/evidence/:tokenId` yêu cầu session của chủ bản ghi hoặc Safe owner hiện tại. Safe owner xem sau khi commitment khớp chain. Nội dung riêng tư không dùng URL công khai.
- `GET /api/events/:id/governance/court` xác minh quyền trọng tài dựa trên Safe.
- Indexer giữ event log theo deployment scope, transaction hash và log index. Bản ghi bằng chứng riêng giữ theo scope/event/token. Encrypted backup có thể chứa bản ghi bằng chứng của V4.

## Giới hạn chính sách và phục hồi

Quorum 2/3 chấp thuận đúng địa chỉ contract, nội dung và nonce Safe. V4 kiểm tra Safe có ba owners, threshold 2, không có module và organizer không thuộc hội đồng tại lúc thực thi. Người dùng có thể phục hồi khi mất quorum bằng timeout, với giá phải trả là toàn sự kiện có thể bắt đầu chờ phân xử chỉ từ một khiếu nại hợp lệ về quyền sở hữu. Một claimant có thể trì hoãn rút tiền và kích hoạt fallback nếu hội đồng vắng mặt. Đây là trade-off của fixture 100%, yêu cầu rà soát nếu thay đổi chính sách.

Mỗi trọng tài cần đọc cùng bằng chứng và dùng cùng hash quyết định. Một quyết định của Safe phản ánh biểu quyết của hội đồng. Dữ liệu thực tế về việc sự kiện diễn ra do hội đồng xác minh bên ngoài chain. Ba tài khoản Hardhat chỉ mô phỏng các bên.
