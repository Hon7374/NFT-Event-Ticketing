# Xác nhận của hai người độc lập — NOT TESTED

## V5.1 · QR ảnh và camera

Đính kèm hai phiếu độc lập với UTC, fingerprint, device, browser, wallet, event/token, nonce, used và receipt. [Quy trình V5.1](MANUAL_V5.md).


Chưa có hai người hoàn thành checklist này. Kết quả race tự động và camera lịch sử không thay thế xác nhận dưới đây.

1. Ghi tên/định danh Người A và B, UTC, thiết bị/trình duyệt, contract/chain31337; hai ví staff khác nhau được organizer cấp quyền cho cùng event.
2. Buyer có một NFT chưa dùng, event đang admission; tạo một proof mới, cho cả hai người cùng kiểm tra trước khi tiêu vé. Không dùng QR của phiên cũ.
3. Mỗi người tự mở trang Check-in và quét bằng camera thật trên thiết bị của mình, xác nhận API preflight hợp lệ.
4. Cùng gửi giao dịch check-in trong thời hạn. Lưu cả hai tx hash/receipt và ảnh kết quả; chỉ một receipt status1/used=true, giao dịch còn lại revert hoặc bị preflight từ chối nếu đến muộn. Nếu muốn chứng minh hai tx cạnh tranh, cần cả hai thực sự được gửi trước khi trạng thái cập nhật, không suy đoán từ hai toast.
5. Đối chiếu chain có đúng một TicketCheckedIn, nonce tăng một và Mongo có một bản confirmed; không có vé bị ghi dùng hai lần. Giữ cả lỗi/revert làm bằng chứng.
6. A và B tự xác nhận kết quả và thời gian; người tổng hợp chỉ đánh PASS khi đủ minh chứng. Nếu lỗi: giữ receipt, ghi FAIL/BLOCKED và kiểm tra quyền, thời hạn QR, mạng và gas, không reset dữ liệu.

| Người | Thiết bị / ví công khai | UTC | Tx / receipt / ảnh | Kết quả / xác nhận |
| --- | --- | --- | --- | --- |
| A | Chưa thực hiện | — | — | NOT TESTED |
| B | Chưa thực hiện | — | — | NOT TESTED |
