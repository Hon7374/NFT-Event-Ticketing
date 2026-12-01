# Xử lý sự cố tại buổi demo

## V5.1 · QR ảnh và camera

Nếu ảnh không đọc được: cắt quanh một QR giữ đủ quiet zone, dùng PNG tải gốc; kiểm định dạng, kích thước và hạn còn lại. Sau lỗi có thể chọn lại file, bật camera hoặc dán JSON. Nếu camera bị giữ bởi ứng dụng khác, kiểm tra quyền và đóng ứng dụng đó.


| Triệu chứng | Kiểm tra và xử lý |
|---|---|
| Không có popup | Kiểm tra extension trong đúng profile test, mở khóa ví, cho phép kết nối đúng origin. |
| Sai mạng hoặc bytecode rỗng | Đọc chainId, RPC, block hash của deployment và /api/config. Chuyển về đúng chain thử và khởi động lại API nếu đổi deployment. |
| Không đủ ETH | Chọn đúng Buyer có ETH trên chain local. |
| Health 503 | Đọc mongo, blockchain và indexer trong /api/health. Mở đúng mongod/RPC của phiên, đợi ready. Giữ nguyên DB. |
| API không tới được | Kiểm port và proxy /api từ chính origin web. Chạy demo:check sau khi các dịch vụ lên. |
| Staff chưa được phân công | So địa chỉ trên header với staff của đúng event. Organizer cấp quyền, chờ receipt rồi đăng nhập lại. |
| Camera bị chặn | Kiểm quyền OS/browser, dùng localhost hoặc HTTPS tin cậy, đóng ứng dụng đang giữ webcam. |
| QR hết hạn | Buyer ký proof mới sau khi cả hai camera sẵn sàng. Kiểm owner, nonce, used và đồng hồ. |
| Pending hoặc mất mạng | Giữ hash, kiểm receipt trên đúng RPC trước khi gửi lại. Nếu được thay thế, ghi hash cuối cùng. |
| Lịch sử chậm | Kiểm receipt, health và cursor. Chờ indexer theo confirmations. Không gửi giao dịch thứ hai để ép refresh. |
