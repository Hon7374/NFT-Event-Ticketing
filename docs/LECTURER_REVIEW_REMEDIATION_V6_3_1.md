# NFTicket V6.3.1 · Đối chiếu phản biện

| # | Vấn đề | Trạng thái và căn cứ |
|---|---|---|
| 1 | MetaMask thật | REQUIRES USER INTERACTION. Cần receipt xác nhận popup mới. |
| 2 | Camera vật lý | BLOCKED BY ENVIRONMENT. Camera mô phỏng có phạm vi riêng. |
| 3 | Cấu hình legacy | RESOLVED & VERIFIED. API và trình ký yêu cầu Hardhat 31337 và loopback. |
| 4 | Luồng V4 qua UI | PARTIALLY RESOLVED. Theo browser test, nghiệm thu bằng extension còn mở. |
| 5 | Ảnh dashboard | PARTIALLY RESOLVED. Gói chứa ảnh theo các vai trò đã chạy. |
| 6 | Startup và seed | PARTIALLY RESOLVED. Warm start đạt, phục hồi và race test còn mở. |
| 7 | Rủi ro timeout | DOCUMENTED DESIGN LIMITATION. Một khiếu nại hợp lệ có thể giữ doanh thu đến khi có quyết định hoặc timeout. |
| 8 | Kiểm thử V4 | PARTIALLY RESOLVED. Thêm ca guard và lịch sử giới hạn Safe owner. |
| 9 | Fingerprint | IMPLEMENTED, NOT FULLY VERIFIED. Freeze và manifest theo candidate. |
| 10 | Hai thiết bị LAN | BLOCKED BY ENVIRONMENT. Chưa có thiết bị thứ hai. |
| 11 | Dependency compatibility | BLOCKED BY UPSTREAM nếu range upstream vẫn lệch. |
| 12 | Container High | PARTIALLY RESOLVED. Gate O căn cứ scan ứng viên. |
| 13 | Monitoring | PARTIALLY RESOLVED. Escrow và timeout có bằng chứng baseline, backup và cảnh báo khác còn mở. |
| 14 | Indexed search | PARTIALLY RESOLVED. Chỉ chấm theo dataset thực chạy và workload đã đo. |
| 15 | UI/UX | PARTIALLY RESOLVED. Banner đã bỏ, chín độ rộng đã kiểm tra; thiết bị thật còn mở. |

| Tiêu chí | Trọng số | Điểm đề xuất | Giới hạn |
|---|---:|---:|---|
| Ý tưởng | 10% | 8/10 | Vé NFT, QR và hoàn tiền giải quyết nghiệp vụ. Phạm vi học tập. |
| Kiến trúc | 15% | 8/10 | API, EVM, Safe và projection phân vai. Nhiều writer cần fencing. |
| Contract và tài chính | 20% | 8/10 | Reserve và timeout on-chain. Quorum và timeout còn rủi ro vận hành. |
| Nghiệp vụ và QR | 15% | 8/10 | Có regression. Camera thật còn thiếu. |
| Giao diện | 10% | 8/10 | Ảnh và đo viewport có thể kiểm tra. Side Panel thật chưa đo. |
| Bảo mật | 10% | 7/10 | Guard rõ ràng. Container và upstream vẫn là gate. |
| Hiệu năng và vận hành | 10% | 7/10 | Đã thiết kế đo thực tế. Còn tải ghi nhiều replica. |
| Minh chứng | 10% | 7/10 | Có archive và fingerprint. Gate thủ công còn mở. |
