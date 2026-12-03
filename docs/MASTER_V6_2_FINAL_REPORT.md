# NFTicket V6.2 — Báo cáo bàn giao

**Quyết định phát hành: PRODUCTION HOLD.** Gói bàn giao dùng để đánh giá bản remediation candidate trên máy local. Trạng thái từng gate nằm dưới đây. Kết quả chạy từ SOURCE, DEMO và INFRASTRUCTURE giải nén được ghi trong sidecar của gói.

## Nguồn và phạm vi

- V6.1 freeze: `e7d28a0a290342bff99f4ef3ff87b7c1020e343c`. V6.2 bắt đầu từ `5d650fff61bc6c50e7c4c5cd06ac0c2d1aef6a75` và overlay đã xác minh. [Đối chiếu baseline](evidence/master-v6.2-final/checkpoint-reconciliation.json)
- Gói checkpoint đã qua clean install, compile, typecheck, lint, contract/API/browser/financial regression và demo local. Các log được khôi phục đúng byte vào [evidence lịch sử](evidence/master-v6.2-final/checkpoint-archive/). Dùng sidecar mới cho kết quả từ gói cuối.
- Runtime, ABI, bytecode, lockfile và harness có fingerprint riêng trong `RELEASE_FREEZE_V6_2.json`. Dữ liệu EVM, MongoDB, ví và key dùng trong kiểm thử là fixture cô lập. Rollback source bằng nhánh V6.1, bundle lịch sử hoặc overlay đã sao lưu; rollback dữ liệu và deployment là quy trình riêng.

## Dependency và container

Clean install của checkpoint đã đạt. Audit tiếp tục báo 0 Critical/High ở full và không finding ở production. npm 11.6.2 vẫn báo override khác range. npm 11.21.3 trả mã 0 trên checkpoint; đây là kết quả toolchain chứ không xác nhận range upstream. Kiểm thử trực tiếp Ethers/ws trên fixture WebSocket, serialize báo cáo JSON và tmp tạo/xóa file/thư mục đã đạt. Lần thử trực tiếp WebSocket với Hardhat timeout và được giữ lại. Ethers 6.17.0, Hardhat 2.30.0 và solc 0.8.26 vẫn giữ ràng buộc upstream tương ứng. [Audit](evidence/master-v6.2-final/v62-final-dep-audit/audit-commands.json) · [Kiểm thử tương thích](evidence/master-v6.2-final/commands/v62-dependency-compat-2.txt)

Build API/web local hoàn tất trên Docker ở D. Trivy quét sáu image Linux amd64 theo ID, kèm SBOM. Có 0 Critical, 24 High và 0 phát hiện secret trong phạm vi image đã quét. Năm image tương ứng với baseline giảm từ 29 xuống 22 High. Alert Receiver bổ sung 2 lượt xuất hiện High. Grafana giảm từ 23 xuống 16. Bốn tag upstream được đối chiếu vẫn trả digest đang ghim. Không bỏ qua finding chưa vá. Compose mặc định vẫn chọn Grafana gốc; bản patched được build và quét riêng, vì vậy không áp số 16 cho image mặc định. [Kết quả và digests](evidence/master-v6.2-final/v62-final-images/summary.json)

## Contract, chính sách và assurance

55 ca contract đạt, gồm 6 ca V3 mới và 9 ca prototype. Ca kế toán V3 kiểm tra 96 lần thử mua trên tám event, sau đó hoàn tiền và quyết toán. V3 còn kiểm tra giới hạn mỗi ví, chuyển vé, giao dịch cạnh tranh, rollback batch và check-in. Prototype kiểm tra quyền theo chủ vé, hạn khiếu nại, quorum fixture, hoàn 0–100%, làm tròn, lỗi thanh toán và cách ly theo event. Fixture 2/3 là công cụ kiểm thử. Chính sách, Safe thực và nghiệm thu vận hành chưa có phê duyệt. [Contract tests](evidence/master-v6.2-final/commands/v62-final-contract-3.txt) · [Bảng quyết định](architecture/DISPUTE_POLICY_DECISION.md)

Slither báo 20 Low và 4 Informational trên phạm vi V3/prototype, 0 Medium/High. Bốn mệnh đề bảo toàn số dư trong Z3 đạt ở mô hình số nguyên. Phân tích này không thay thế symbolic execution trên bytecode, fuzz mở rộng hay invariant nhiều actor cho hai hợp đồng mới. Kết quả tương ứng ở V6.1 vẫn là dữ liệu lịch sử. [Slither](evidence/master-v6.2-final/security/slither-v3-prototype.json) · [Z3](evidence/master-v6.2-final/security/dispute-accounting-z3.json)

## Truy vấn, replica và monitoring

- Đường tìm kiếm n-gram bật qua cấu hình giữ substring Unicode. Fixture thử 202 tài liệu, đọc 2 và giữ kết quả đúng. Backfill thử nghiệm khóa scope và chỉ áp dụng ở bản sao. Workload 100 sự kiện cho thấy chi phí số truy vấn Mongo tăng từ 1 lên 2 trên đường indexed, còn p95 thay đổi theo concurrency. Giữ chế độ opt-in khi chưa có bằng chứng quy mô và rollout. [Kết quả đề xuất](evidence/master-v6.2/indexed-discovery-final.txt)
- Limiter Mongo chia sẻ fixed window qua hai reader process. Test xác minh lệnh nguyên tử, scope, refresh window, fail-closed và hai ví riêng. Bài process chứng minh auth bucket dùng chung, phiên dùng qua A/B, logout, nonce một lần và reader không tự ghi cursor. Worker khởi động lại và tiếp tục cursor. Tách replica dựa vào singleton vận hành, chưa chứng minh failover phân tán, fencing hoặc consistency của toàn bộ giao dịch tài chính qua nhiều replica. [Test hai replica](evidence/master-v6.2-final/v62-final-replicas/summary.json) · [Runbook](operations/REPLICA_TOPOLOGY_V6_2.md)
- Đối chiếu escrow lấy event totals, nghĩa vụ và số dư tại một block rồi kiểm block hash. Tách surplus khỏi mismatch. Có metrics và rule cho mismatch/unavailable. Test logic phân biệt mất cân đối và thay đổi block. Image API mới trả metric `available=1`, `mismatch=0` trong fixture container. Bài APIDown của checkpoint có firing/delivery/resolved, còn fault injection và delivery của alert nghiệp vụ mới chưa nghiệm thu. [Targeted tests](evidence/master-v6.2-final/commands/v62-final-targeted.txt)

## Backup và hiệu năng

Checkpoint đã chạy backup định kỳ hai lần, dùng hai key, xác minh dữ liệu 100 bản ghi và khôi phục một refund. Lượt mới bổ sung chế độ quarantine opt-in, hash trước khi áp dụng và giữ tối thiểu hai snapshot gần nhất nếu có. Bài test lock dùng process thật bị dừng, từ chối PID còn sống và marker máy khác, giữ lại log owner stale. Off-host, RPO/RTO nhiều event và nghiệm thu retention ở môi trường đích còn mở. [Runbook](operations/BACKUP_JOB_V6_2.md)

Soak checkpoint đạt 1.784 yêu cầu trên 11 đường đọc trong 1.802 giây với escrow khớp. Hai script backup khác fingerprint với snapshot soak cũ và không nằm trên đường thực thi benchmark. API lại thay đổi sau checkpoint khi thêm limiter, reader và metrics, nên kết quả cũ không được tính là soak của source hiện tại. Bài soak mới chạy với 100 event, V3, index bật, limiter Mongo và một worker. Phạm vi hỗn hợp đọc không bao hàm tải ghi tài chính đồng thời, nhiều replica hoặc ảnh hưởng off-host backup. Kết quả đo mới nếu đủ thời lượng được ghi bằng evidence riêng.

Profile local 100 event với V3 và limiter Mongo ghi p95 tối đa 411 ms trong load page/search 10–25 worker, không lỗi. Stress/spike page 50 worker ghi p95 tối đa 792/759 ms. Probe sau 61 giây trả HTTP 200. Các lượt này chưa xác định điểm bão hòa, ảnh hưởng backup hay năng lực ở 1.000 event hoặc nhiều replica. [Load](evidence/master-v6.2-final/capacity/load-load.json) · [Stress](evidence/master-v6.2-final/capacity/load-stress.json) · [Spike](evidence/master-v6.2-final/capacity/load-spike.json)

## Gate A–P

| Gate | Kết luận tại freeze |
|---|---|
| A · Toolchain | HOLD: direct compatibility có bằng chứng, khác declared range chưa được upstream xử lý |
| B · Secrets | Đạt local trong phạm vi archive secret scan và token rotation đã thử |
| C · Smart contract | Đạt regression local cho phạm vi 55 ca. Phạm vi audit nâng cao ở G |
| D · Backup | Một phần local. Chưa có off-host, quy mô RPO/RTO đích và chính sách dọn dữ liệu thật |
| E · Monitoring | Một phần. APIDown đã xác minh ở checkpoint; alert nghiệp vụ mới chưa có vòng đời đầy đủ |
| F · Performance | Một phần. Có soak checkpoint; lần chạy mới và capacity nhiều replica cần evidence đúng phạm vi |
| G · Audit | Một phần. Static và mô hình Z3 đạt phạm vi đã nêu. EVM symbolic và fuzz/invariant mới còn mở |
| H · Regression | Có regression V3 và API local. Clean regression từ source ZIP xem sidecar |
| I · Release | Xem CRC, checksum, manifest, extraction và clean run trong sidecar |
| J · Manual & Testnet | BLOCKED: cần thiết bị thật, hai người độc lập và môi trường Sepolia/HTTPS được cho phép |
| K · Audit độc lập | BLOCKED: cần reviewer bên thứ ba |
| L · Vận hành production | BLOCKED: cần hạ tầng đích và biên bản nghiệm thu |
| M · Financial governance | REQUIRES OWNER APPROVAL: điều kiện giải ngân, khóa tài sản, timeout và quyền xử lý |
| N · Container & CI | Một phần. Có build/scan local; V6.2 chưa push/chạy CI remote |
| O · Strict containers | HOLD: còn 24 High trên sáu image đã quét |
| P · Distributed consistency | Một phần local: two-reader/one-writer đã thử, multi-replica write và reorg acceptance còn mở |

Tiếp tục ưu tiên khắc phục High theo phiên bản upstream, nghiệm thu financial monitoring và finance/projection qua nhiều replica, rồi nghiệm thu thiết bị, staging, testnet và chính sách. Không deploy Mainnet từ gói này.
