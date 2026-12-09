# NFTicket V6.3 · Theo dõi nghiệm thu

Phạm vi Hardhat Local chain 31337, ETH giả lập. Chủ sở hữu đã cho phép dùng chính sách thử nghiệm 72 giờ, 14 ngày, Safe 2/3 và timeout hoàn 100%.

| Milestone | Trạng thái | Kết quả và điều kiện còn lại |
|---|---|---|
| M0 · Bảo toàn V6.2 | VERIFIED | Worktree ổ D và nhánh `upgrade/nfticket-v6.3`. Đối chiếu sidecar, checksum và 216 lượt kiểm thử chính từ gói V6.2. |
| M1 · Smart contract | PARTIAL | V4, dispute theo vé và quyết định theo event, reserve, settlement và timeout. Acceptance nâng cao theo M5. |
| M2 · Safe | PARTIAL | Dùng Safe 1.5.0 2/3, kiểm quorum, replay và chain domain. Cần đầy đủ rotation, revocation và recovery. |
| M3 · Full stack | PARTIAL | Buyer và court trên giao diện, evidence riêng tư, V4 API và log indexer. Cần mở rộng truy vấn danh sách và lịch sử khiếu nại. |
| M4 · Regression tài chính | PARTIAL | Tích hợp EVM, MongoDB, hai Safe owner và browser fixture. Nghiệm thu MetaMask thật ở M11. |
| M5 · Fuzz, invariant, symbolic | PARTIAL | Có harness riêng cho V4. Chỉ tính kết quả công cụ đã chạy trên candidate. |
| M6 · Dependency | PARTIAL | Registry audit đầy đủ 22 phát hiện Low/Moderate, runtime 0 phát hiện. Khoảng tương thích override upstream còn mở. |
| M7 · Container | PARTIAL | Build và số liệu scan ghi ở báo cáo. Tiêu chuẩn zero High còn phụ thuộc kết quả từng image. |
| M8 · Monitoring | PARTIAL | Kế thừa reconciliation và APIDown của V6.2. Cần bài alert V4 end to end cho timeout, dispute, backup và settlement. |
| M9 · Distributed indexer | PARTIAL | Projection sự kiện V4 dùng scope và cursor hiện có. Còn nghiệm thu fencing/reorg dưới tải nhiều replica. |
| M10 · Hiệu năng | PARTIAL | Benchmark V4 và soak đọc có số liệu theo báo cáo. Tải ghi đồng thời, backup interference và saturation vẫn cần số liệu. |
| M11 · Nghiệm thu toàn hệ thống | PARTIAL | Hạ tầng local, kết quả hồi quy và giới hạn bằng chứng trong báo cáo. MetaMask, camera vật lý và LAN cần thiết bị thật. |
| M12 · Bàn giao | PARTIAL | Kiểm tra từng gói và checksum theo sidecar. Trạng thái sandbox chỉ được nâng khi đạt acceptance. |

Rollback source về worktree V6.2 `D:/NFT-Event-Ticketing`. Demo V4 dùng deployment, database và ví giả lập riêng. Dữ liệu V1–V3 không được migrate tự động.
