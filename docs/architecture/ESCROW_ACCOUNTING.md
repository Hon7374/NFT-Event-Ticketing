# Kế toán ký quỹ

Mỗi lần mua thành công tăng `gross` và `totalLiability` đúng `msg.value`, bằng `price × quantity`. Event chưa quyết toán giữ `gross - refunded`. Event đã hủy báo số này là `refundLiability`. Khi quyết toán, `escrow` về 0 và `withdrawable` tăng bằng `gross`. `claimRefund` và `withdrawEventRevenue` giảm nghĩa vụ tổng đúng giá trị payout. Giao dịch revert hoàn tác toàn bộ sổ và chuyển ETH.

`gross = escrow + refunded + withdrawable + withdrawn` theo từng event. `totalLiability = sum(escrow + withdrawable)` và luôn nhỏ hơn hoặc bằng số dư hợp đồng. Nếu tồn tại ETH dư ngoài luồng mua, số dư và nghĩa vụ có thể khác. Event hủy không được quyết toán, và giá vé từ market thứ cấp không thay đổi `price` lúc mint.

Indexer lưu đối soát theo `(scope, transactionHash, logIndex)`. API đọc số liệu trực tiếp từ hợp đồng. Lịch sử đã xác nhận ghi `EventCancelled`, `TicketRefunded`, `EventFinalized`, `RevenueReleased`, `RevenueWithdrawn`. Reorg xóa projection của đúng scope và phát lại từ deployment.
