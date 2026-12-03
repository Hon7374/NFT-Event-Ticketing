# NFTicket V6.2 — Checkpoint xử lý vấn đề

Trạng thái: **REMEDIATION CANDIDATE · PRODUCTION HOLD**.

V6.2 phát triển từ baseline `5d650fff61bc6c50e7c4c5cd06ac0c2d1aef6a75` trên nhánh riêng. Mốc này bổ sung build container có cache tải npm, chương trình quét theo image ID và tạo SBOM, bài đo soak hỗn hợp và prototype chính sách tranh chấp. Các kiểm thử dùng Hardhat và MongoDB cô lập trên ổ D.

API và web đã build trên Docker Desktop sau khi chuyển dữ liệu sang D. Phương án nâng package Alpine của Grafana giảm số phát hiện High từ 23 xuống 16. Những phát hiện còn lại nằm trong thành phần đã biên dịch. [Kết quả Grafana](evidence/master-v6.2/container/grafana-patched/summary.json)

## Truy vấn tìm kiếm

`SEARCH_INDEX_ENABLED=1` cho phép dùng index n-gram theo deployment scope. MongoDB tìm ứng viên từ tối đa ba gram, API kiểm tra lại substring theo chữ thường tiếng Việt và đọc dữ liệu on-chain theo block. Kiểm thử với 202 tài liệu trong scope xác nhận kết quả Unicode giống đường cũ và MongoDB chỉ đọc 2 tài liệu qua hai nhánh truy vấn. Truy vấn ngắn, chuỗi khớp metadata mặc định và tài liệu legacy còn đường xử lý tương thích. Bài thử này chưa xác định dung lượng index hay chi phí ghi trên staging.

Lệnh `node --import tsx scripts/backfill-event-search.ts --plan <scope>` đếm bản ghi legacy. `--apply` giới hạn ở bản sao development/test. Không bật truy vấn index trong rollout có phiên bản cũ còn sửa metadata vì phiên bản đó chưa cập nhật gram. Có thể tắt truy vấn index bằng `SEARCH_INDEX_ENABLED=0`.

## Phạm vi prototype

`EventTicketDisputePrototype` dùng cơ chế bán vé của V3 và giữ tiền đến khi cửa sổ khiếu nại 72 giờ đóng. Chủ vé được chốt bằng cách khóa chuyển nhượng từ thời điểm kết thúc. Court chỉ quyết định tỷ lệ hoàn theo event. Hợp đồng dự phòng phần hoàn trước khi cho rút tiền và cho chủ vé tự claim từng vé. Hạn phân xử và tỷ lệ hoàn khi quá hạn được cấu hình tại lúc triển khai thử. Fixture 2/3 mô phỏng court cho bài kiểm thử. Triển khai thực tế cần court được lựa chọn và nghiệm thu riêng.

Không có cấu hình API, ABI triển khai hoặc script deploy prototype vào mạng thật. Chính sách chính thức, tỷ lệ timeout, quyền với vé đã check-in, cách xử lý phần lẻ và điều kiện phúc tra còn chờ quyết định trong [bảng chính sách](architecture/DISPUTE_POLICY_DECISION.md).

## Đọc kết quả

- [Tiến độ theo mốc](MASTER_V6_2_TASKS.md) và [baseline](evidence/master-v6.2/baseline.json) phân biệt kết quả trên source ban đầu với kết quả của checkpoint.
- Dữ liệu quét gắn với ID và platform cụ thể. Finding còn High giữ Gate O ở HOLD.
- Soak hỗn hợp trên API local và V3 với index bật đã chạy 1.802 giây tải, 1.784 yêu cầu trên 11 đường đọc và không có lỗi hay HTTP 429. API staff có p95 khoảng 734 ms, tìm kiếm khoảng 231 ms. Escrow được đối chiếu trước và sau. Phạm vi này chưa đo nhiều replica, khôi phục trong lúc chạy hoặc tác động backup cùng monitoring trên staging. [Soak](evidence/master-v6.2/soak-v3-load.json)
- [Backup job](operations/BACKUP_JOB_V6_2.md) có lịch lặp, lock, chọn key theo cấu hình, xác minh trước khi xuất snapshot và lập kế hoạch retention. Hạ tầng lịch chạy và xóa theo retention cần chính sách riêng.
- Gói checkpoint kèm sidecar cho kết quả CRC, manifest, giải nén và lần chạy lại từ thư mục trích xuất. Kết quả archive không thay thế nghiệm thu các gate.

Các mục còn mở gồm truy vấn index trên workload mục tiêu, điều phối Indexer, giới hạn phân tán, monitoring/backup đầy đủ, testnet, thiết bị thật, kiểm toán bên thứ ba và phê duyệt nghiệp vụ.

| Gate | Trạng thái checkpoint |
|---|---|
| A — Dependency | Audit baseline sạch High/Critical. npm ghim phiên bản đã kiểm tra cây. Chưa xử lý các range upstream. |
| B — Secrets | Có xác minh baseline. Kết quả gói mới được ghi trong sidecar. |
| C — Contract | 43 ca hợp đồng đạt local, gồm 3 ca prototype. Fuzz/invariant mới còn mở. |
| D — Phục hồi | Fixture 100 metadata đạt backup định kỳ, xác minh hai key, overlap, kế hoạch retention và phục hồi một refund. Off-host và vận hành thực tế còn mở. |
| E — Monitoring | HTTPS, dashboard, APIDown firing/resolved và metrics token rotation đã đạt local. Cảnh báo tài chính và backup còn mở. |
| F — Hiệu năng | Soak đọc hỗn hợp đạt local trên V3. Chưa nghiệm thu load hỗn hợp trên môi trường mục tiêu. |
| G — Security automation | Có scan container và regression contract. Formal verification mới còn mở. |
| H — Functional | Baseline và kiểm thử có phạm vi riêng. Xem sidecar về lần chạy trên archive. |
| I — Release | Gói checkpoint. Final freeze còn mở. |
| J — Testnet/thiết bị | Chưa nghiệm thu V6.2. |
| K — Kiểm toán bên thứ ba | Đang chờ. |
| L — Production operations | Chưa có nghiệm thu trên hạ tầng mục tiêu. |
| M — Financial governance | Chính sách chính thức chờ phê duyệt. |
| N — Container/CI | Có build và scan local. Chưa xác minh CI remote V6.2. |
| O — Strict container | HOLD do còn High. |
| P — Nhiều replica | Chưa nghiệm thu. |
