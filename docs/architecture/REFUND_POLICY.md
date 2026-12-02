# ADR V6 · Hủy sự kiện và hoàn tiền

Quyết định nghiệp vụ áp dụng cho deployment V2. NFT và giao dịch V5.1 tiếp tục tồn tại trên deployment gốc.

| Thao tác | Chủ thể | Điều kiện theo timestamp của block | Hệ quả |
| --- | --- | --- | --- |
| Mở hoặc đóng bán | Organizer của event | Trước `saleEnd`, event chưa hủy | Cập nhật công tắc bán. Check-in theo lịch riêng. |
| Mua vé | Ví mua | `[saleStart, saleEnd)`, còn vé, công tắc mở | Giữ đúng ETH đã trả cho từng NFT. Mint tối đa 10 vé mỗi giao dịch. |
| Hủy | Organizer của event | Trước `eventStart - 1 giờ`, event chưa quyết toán | Chuyển vĩnh viễn sang CANCELLED, dừng bán và check-in, khóa chuyển NFT của event. |
| Hoàn tiền | Chủ sở hữu NFT | Event đã hủy, vé chưa claim | Ghi nhận claim một lần, tăng nonce, chuyển đúng ETH mua gốc đến địa chỉ do chủ vé chọn. |
| Check-in | Organizer hoặc Staff được cấp quyền | `[eventStart - 1 giờ, eventEnd]`, event chưa hủy | Xác minh EIP-712 và nonce, đánh dấu vé đã dùng. |
| Quyết toán | Bất kỳ ví nào | `timestamp > eventEnd`, event chưa hủy và chưa quyết toán | Cho phép Organizer rút tổng doanh thu của event. |
| Rút | Organizer của event | Đã quyết toán và còn khoản được rút | Trừ sổ kế toán trước khi chuyển ETH. |

`UPCOMING`, `SALE_OPEN`, `SALE_CLOSED`, `SOLD_OUT`, `ONGOING` và `COMPLETED` được suy ra từ thời gian, công tắc bán và lượng vé. `CANCELLED` có ưu tiên cao nhất. Quyết toán có cờ riêng để UI phân biệt sự kiện đã kết thúc và số tiền có thể rút. Đúng thời điểm mở check-in, quyền hủy hết hiệu lực. Đúng `eventEnd`, check-in vẫn hợp lệ và quyết toán chưa khả dụng.

Giá gốc ghi trong event là bất biến và giống nhau cho từng vé cùng event. Vé tặng hoặc bán lại vẫn mang quyền nhận khoản giá gốc. ERC-721 approval chỉ cấp quyền chuyển trước khi hủy. Sau khi hủy, claim thuộc chủ vé và có thể chỉ định địa chỉ tiếp nhận ETH. Vé miễn phí có thể ghi nhận claim bằng 0 ETH. Gas và giá bán lại nằm ngoài khoản hoàn. Claim giữ lại NFT trong lịch sử ownership và khóa quyền sử dụng. Giao dịch gửi ETH thất bại hoàn tác trạng thái claim, để chủ vé có thể thử với địa chỉ khác.

Khi chưa quyết toán, `gross - refunded` là số tiền của event còn giữ trong contract. Khi đã quyết toán, `gross - withdrawn` là số có thể rút của event. Sự kiện hủy dành toàn bộ phần còn lại cho claim đến khi hết nghĩa vụ. Hủy và quyết toán chỉ cập nhật một event. ETH được gửi cưỡng bức không cấp quyền nhận ETH cho bất kỳ ví nào. Các giao dịch mint, hủy, quyết toán, claim, check-in và rút dùng chung khóa chống reentrancy. ERC-721 receiver vẫn có thể chuyển vé trước khi hủy. Quyền claim theo chủ hiện tại và giá gốc gắn với event.

Không có thời hạn tịch thu tiền hoàn. Trường hợp gián đoạn sau giờ mở check-in cần một quyết định nghiệp vụ riêng. Địa chỉ hợp đồng V2 đã đủ để tách EIP-712 khỏi V5.1. Schema, version và TTL tiếp tục dùng cấu hình đã kiểm tra ở V5.1.
