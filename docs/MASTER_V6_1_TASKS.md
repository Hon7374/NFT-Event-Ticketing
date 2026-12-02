# NFTicket V6.1 · Theo dõi nghiệm thu

Nhánh `upgrade/nfticket-v6.1` bắt đầu từ V6 `4ab1d2f50877fd1f60f3f383c1c6b87a208d5d55`. Git bundle độc lập lưu cả V5.1 và V6 tại `D:/NFTicket-v6-preservation-4ab1d2f/baseline.bundle` với SHA-256 `09658e26ed5392627a3d77c1b40ccddd96bd30d55011f4f1d11d19842b411ae9`. Các workload dùng MongoDB và EVM thử nghiệm riêng.

| Phase | Trạng thái | Kết quả và phần còn lại |
| --- | --- | --- |
| 0 · Bảo toàn baseline | PASS | Bundle đầy đủ, worktree detached, cài sạch và lượt chạy lại baseline. [Ledger](evidence/master-v6.1/baseline-regression-retry/regression-commands.json) |
| 1 · Dependency | FAIL | Hardhat 2.30.0. Cả hai audit đạt 0 Critical/High. Ba override vẫn nằm ngoài range upstream. [Audit](evidence/master-v6.1/candidate-audit/audit-commands.json) |
| 2 · Callback ERC-721 | PASS LOCAL | Mint và ghi mapping cả lô trước callback. Kiểm tra từng cỡ lô và rollback khi callback giữa lô từ chối. [Slither V2](evidence/master-v6.1/slither-v2.json) |
| 3 · Fuzz, invariant | PASS LOCAL | Foundry profile audit với ba ví mua và sổ đối chiếu độc lập. Handler bao phủ mua, hủy, hoàn, chuyển vé, quyết toán và rút. [Foundry](evidence/master-v6.1/foundry-standard.log) |
| 4 · Symbolic | PASS LOCAL | Hai bài Halmos qua trên EVM bytecode. Z3 kiểm năm chuyển đổi mô hình số nguyên. Phạm vi toàn bộ lifecycle và callback còn mở. [Halmos](evidence/master-v6.1/halmos-final.json) · [Z3](evidence/master-v6.1/z3-model.json) |
| 5 · Financial governance | BLOCKED | Chủ dự án cần duyệt chính sách sự kiện không diễn ra và tranh chấp. [Đánh giá chính sách](architecture/EVENT_FAILURE_POLICY_V6_1.md) |
| 6 · Discovery và indexer | IN PROGRESS | Gom metadata theo ID, xác minh ứng viên tìm kiếm ở cùng block và chia sẻ RPC đồng thời. SLO local đạt với dataset 1.000 event ở profile đã đo. Projection substring có index và mở rộng indexer còn mở. |
| 7 · Rate limit | PASS LOCAL | Hạn mức IP cho public và auth. Check-in kết hợp hạn mức mạng với hạn mức ví sau auth. Bài test hai cookie cùng ví và hai ví trên cùng mạng đạt. Store nhiều instance còn mở. |
| 8 · Capacity | PASS LOCAL | Load/benchmark 100 và 1.000 event, stress, spike, cùng fixture tài chính. Soak 30 phút cho đường page và lượt smoke trên mã sau tối ưu search. |
| 9 · Monitoring | IN PROGRESS | CPU alert, Grafana local và webhook APIDown firing/resolved có evidence. Metrics backup, escrow, refund và kênh nhận alert thật còn mở. |
| 10 · Containers | IN PROGRESS | Build, config, runtime TLS, health, quyền nonroot và persistence local được kiểm. Phân tích Trivy và CVE chưa xử lý nằm trong báo cáo. |
| 11 · Backup & DR | PASS LOCAL | Snapshot mã hóa 10.000 metadata, phục hồi đủ nội dung và replay hoàn tiền. Sai scope, sai khóa, file hỏng và target đã dùng bị từ chối. Lịch, retention và rotation trên staging còn mở. [Drill](evidence/master-v6.1/recovery-10000.json) |
| 12 · Secrets | PASS LOCAL | Kiểm cấu hình, session rotation, secret mount và rotation metrics token. Secret store và rotation trên staging cần nghiệm thu. |
| 13 · CI | NOT TESTED | Workflow đã cấu hình với action pin theo commit, audit, regression, dependency tree và container build. Cần kết quả GitHub Actions trên nhánh ứng viên. |
| 14 · Regression | PASS LOCAL | 194 lượt kiểm thử chính và 35 lượt integration. Ledger từng lượt ghi cả lỗi và lần chạy lại. |
| 15 · Manual, Sepolia, HTTPS | NOT TESTED | Cần người vận hành, hai thiết bị, camera, ví thật, endpoint public HTTPS và Sepolia test ETH. |
| 16 · Independent audit | BLOCKED | EXTERNAL AUDIT PENDING. Cần báo cáo của bên thứ ba cho fingerprint cuối. |
| 17 · Evidence | PASS LOCAL | Ledger theo phiên, manifest SHA-256 và fingerprint. Phạm vi benchmark, source và container version được đối chiếu theo mục nghiệm thu. |
| 18 · Docs và UML | PASS | Báo cáo, backlog, chính sách, hướng dẫn demo và UML của snapshot tìm kiếm V6.1. |
| 19 · Gói phát hành | PASS LOCAL | Đã dựng thử đủ bảy ZIP, SHA256SUMS, sidecar và gói tổng. Gói cuối dùng source commit trong freeze. |
| 20 · Xác minh archive | PASS LOCAL | Lượt dựng thử cài sạch, rebuild, regression, deploy smoke và demo từ ZIP đều đạt. Sidecar của gói cuối ghi kết quả xác minh trên đúng archive bàn giao. |
| 21 · Báo cáo | PASS | [MASTER_V6_1_FINAL_REPORT.md](MASTER_V6_1_FINAL_REPORT.md) |
| 22 · Gates A–N | HOLD | Trạng thái từng gate trong báo cáo và freeze. |
| 23 · Freeze | HOLD | Đã lập fingerprint ứng viên kiểm toán. Production giữ HOLD theo các gate trong [freeze](../RELEASE_FREEZE_V6_1.json). |

Rollback ứng dụng dùng nhánh `upgrade/nfticket-v6`, manifest deployment V6 đã lưu và backup đúng scope. V5.1 tại `133fbe2` là baseline ổn định riêng. Mỗi bản triển khai contract cần địa chỉ và manifest riêng.
