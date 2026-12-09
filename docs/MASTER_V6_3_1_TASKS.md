# NFTicket V6.3.1 · Theo dõi nghiệm thu

| Mốc | Trạng thái | Phạm vi |
|---|---|---|
| M0 · Baseline | VERIFIED | Worktree ổ D, backup source, instance V4 và dữ liệu demo được nhận diện. |
| M1 · Giao diện | VERIFIED | Bỏ dải vàng thường trực, kiểm tra Chrome ở chín độ rộng. |
| M2 · Hardhat Local | VERIFIED | V4 mặc định, loopback, chain ID, genesis, instance, receipt, bytecode và Safe. |
| M3 · Startup và seed | VERIFIED LOCAL | Warm start đạt trên demo. Container cô lập qua cold start, từ chối chạy đồng thời và reuse với đúng ba event. Khôi phục sau mất node vẫn cần diễn tập. [Log](evidence/master-v6.3.1/start-cold-container.json) |
| M4 · Vai trò | VERIFIED | Browser V4 kiểm tra Admin cấp và thu hồi Organizer với receipt đúng. Nghiệm thu extension thật theo M5. |
| M5 · MetaMask và camera | BLOCKED | Cần popup thật và thiết bị vật lý. |
| M6 · Governance | PARTIAL | API kiểm tra quyền xem lịch sử và browser qua luồng hồ sơ, Safe, hoàn một phần. Còn bộ lọc và tìm kiếm đa sự kiện. |
| M7 · V4 | VERIFIED LOCAL | Contract, API và browser V4 chạy clean, có bằng chứng V4 QR và governance. |
| M8 · Fuzz, invariant, Halmos | PARTIAL | Foundry chạy lại; Halmos giải toàn dải bps cho một entitlement với giá cố định, chưa bao phủ mọi actor và callback. |
| M9 · LAN và writer | PARTIAL | Loopback đạt; LAN, fencing và failover còn mở. |
| M10 · Hiệu năng | PARTIAL | So sánh search 1.000 sự kiện, chưa đạt nghiệm thu tải ghi phân tán. |
| M11 · Backup và monitoring | PARTIAL | Recovery V4 đã chạy, alert/delivery rộng hơn còn mở. |
| M12 · Regression và soak | VERIFIED LOCAL | Clean regression và soak đọc trên sandbox có ledger và đối chiếu escrow. |
| M13 · Evidence | VERIFIED LOCAL | Ảnh, raw log và fingerprint theo từng lần chạy. |
| M14 · Bàn giao | VERIFIED ARCHIVE | SHA-256, manifest và sidecar của ứng viên sandbox. |
