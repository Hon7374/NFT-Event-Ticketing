# NFTicket V6.3.1 · Theo dõi nghiệm thu

| Mốc | Trạng thái | Phạm vi |
|---|---|---|
| M0 · Baseline | VERIFIED | Worktree ổ D, backup source, instance V4 và dữ liệu demo được nhận diện. |
| M1 · Giao diện | VERIFIED | Bỏ dải vàng thường trực, kiểm tra Chrome ở chín độ rộng. |
| M2 · Hardhat Local | VERIFIED | V4 mặc định, loopback, chain ID, genesis, instance, receipt, bytecode và Safe. |
| M3 · Startup và seed | PARTIAL | Warm start đạt. Cold start, phục hồi và race test cần nghiệm thu. |
| M4 · Vai trò | VERIFIED | Browser V4 kiểm tra Admin cấp và thu hồi Organizer với receipt đúng. Nghiệm thu extension thật theo M5. |
| M5 · MetaMask và camera | BLOCKED | Cần popup thật và thiết bị vật lý. |
| M6 · Governance | PARTIAL | API kiểm tra quyền xem lịch sử và browser qua luồng hồ sơ, Safe, hoàn một phần. Còn bộ lọc và tìm kiếm đa sự kiện. |
| M7 · V4 | IN PROGRESS | Chạy contract và full-stack regression. |
| M8 · Fuzz, invariant, Halmos | IN PROGRESS | Chỉ tính log mới đã chạy. |
| M9 · LAN và writer | PARTIAL | Loopback đạt; LAN, fencing và failover còn mở. |
| M10 · Hiệu năng | IN PROGRESS | Candidate được đo lại theo SLO cũ. |
| M11 · Backup và monitoring | PARTIAL | Recovery V4 đã chạy, alert/delivery rộng hơn còn mở. |
| M12 · Regression và soak | IN PROGRESS | Theo ledger và kết quả đo thực tế. |
| M13 · Evidence | IN PROGRESS | Ảnh, raw log và fingerprint theo từng lần chạy. |
| M14 · Bàn giao | IN PROGRESS | Kiểm tra từng archive trước khi chốt. |
