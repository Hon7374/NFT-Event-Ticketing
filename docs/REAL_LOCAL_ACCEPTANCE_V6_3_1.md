# NFTicket V6.3.1 · Nghiệm thu local

| ID | Thao tác | Kết quả |
|---|---|---|
| LIVE-01 | Đọc health/config và chạy startup khi dịch vụ đã chạy | PASS. Giữ cùng instance V4 tại localhost:5173, API sẵn sàng. |
| UI-01 | Chrome mở trang chủ, danh sách, chi tiết và cổng ví ở chín độ rộng | PASS. Không có dải vàng thường trực hoặc tràn ngang. |
| NET-01 | Thử cấu hình khác chain 31337, public RPC, sai manifest, genesis, instance, bytecode và Safe | PASS trong fixture cô lập. |
| WALLET-01 | Buyer xác nhận giao dịch qua popup MetaMask thật | BLOCKED. Chữ ký đăng nhập V6.3 là bằng chứng lịch sử. |
| QR-01 | Camera vật lý và QR từ thiết bị khác | BLOCKED. Camera mô phỏng và QR ảnh có log riêng. |
| LAN-01 | Thử UI và ví qua thiết bị thứ hai | BLOCKED. Môi trường hiện tại nghe loopback. |

[Ảnh trước](evidence/master-v6.3.1/before-desktop.png) · [Ảnh sau](evidence/master-v6.3.1/after-desktop.png) · [Ma trận độ rộng](evidence/master-v6.3.1/responsive.json)
