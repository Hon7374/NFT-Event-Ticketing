# NFTicket V6.1 · Theo dõi nghiệm thu

Nhánh `upgrade/nfticket-v6.1` bắt đầu từ V6 `4ab1d2f50877fd1f60f3f383c1c6b87a208d5d55`. Git bundle độc lập lưu cả V5.1 và V6 tại `D:/NFTicket-v6-preservation-4ab1d2f/baseline.bundle` với SHA-256 `09658e26ed5392627a3d77c1b40ccddd96bd30d55011f4f1d11d19842b411ae9`. Các workload dùng MongoDB và EVM thử nghiệm riêng.

| Phase | Trạng thái | Kết quả và phần còn lại |
| --- | --- | --- |
| 0 · Bảo toàn baseline | PASS | Bundle đầy đủ, worktree detached, cài sạch và lượt chạy lại baseline. [Ledger](evidence/master-v6.1/baseline-regression-retry/regression-commands.json) |
| 1 · Dependency | FAIL | Hardhat 2.30.0. Cả hai audit đạt 0 Critical/High. Ba override vẫn nằm ngoài range upstream. [Audit](evidence/master-v6.1/candidate-audit/audit-commands.json) |
| 2 · Callback ERC-721 | PASS LOCAL | Mint và ghi mapping cả lô trước callback. Kiểm tra từng cỡ lô và rollback khi callback giữa lô từ chối. [Slither V2](evidence/master-v6.1/slither-v2.json) |
| 3 · Fuzz, invariant | PASS LOCAL | Foundry profile audit với ba ví mua và sổ đối chiếu độc lập. Handler bao phủ mua, hủy, hoàn, chuyển vé, quyết toán và rút. [Foundry](evidence/master-v6.1/foundry-standard.log) |
| 4 · Symbolic | IN PROGRESS | Z3 kiểm mô hình số nguyên. Có kịch bản Halmos kiểm bytecode với giá và số vé symbolic. Phạm vi symbolic toàn bộ lifecycle còn mở. [Z3](evidence/master-v6.1/z3-model.json) |
| 5 · Financial governance | BLOCKED | Chủ dự án cần duyệt chính sách sự kiện không diễn ra và tranh chấp. [Đánh giá chính sách](architecture/EVENT_FAILURE_POLICY_V6_1.md) |
| 6 · Discovery và indexer | IN PROGRESS | Gom truy vấn metadata và dùng chung lượt đọc on-chain đồng thời tại cùng block. Projection tìm kiếm theo index, freshness và indexer mở rộng còn mở. |
| 7 · Rate limit | TODO | Cần ngân sách theo lớp endpoint, phiên staff và chính sách cho nhiều instance. |
| 8 · Capacity | IN PROGRESS | Đo tải/page/search, stress, spike, cùng fixture tài chính. Theo dõi soak liên tục và ngưỡng SLO từ kết quả thô. |
| 9 · Monitoring | BLOCKED | Đã thêm CPU alert. Cần chạy Grafana, xác minh alert delivery/resolved và bổ sung nguồn metrics backup, escrow, refund. |
| 10 · Containers | BLOCKED | Compose config hợp lệ. Docker Desktop báo hết ổ C: khi khởi động engine. Cần image build, runtime và container scan. |
| 11 · Backup & DR | PASS LOCAL | Snapshot mã hóa 1.000 metadata, phục hồi đủ nội dung, replay hoàn tiền. Sai scope, sai khóa, file hỏng và target đã dùng đều bị từ chối. Lịch, retention và rotation trên staging còn mở. [Drill](evidence/master-v6.1/recovery-1000.json) |
| 12 · Secrets | IN PROGRESS | Unit regression cấu hình và rotation phiên ở local. Secret store, rotation trên staging và scan final archive còn cần nghiệm thu. |
| 13 · CI | NOT TESTED | Workflow đã cấu hình với action pin theo commit, audit, regression, dependency tree và container build. Cần kết quả GitHub Actions trên nhánh ứng viên. |
| 14 · Regression | IN PROGRESS | Compile, contract/API/frontend unit, integration và E2E được chạy với ledger theo từng lượt. |
| 15 · Manual, Sepolia, HTTPS | NOT TESTED | Cần người vận hành, hai thiết bị, camera, ví thật, endpoint public HTTPS và Sepolia test ETH. |
| 16 · Independent audit | BLOCKED | EXTERNAL AUDIT PENDING. Cần báo cáo của bên thứ ba cho fingerprint cuối. |
| 17 · Evidence | IN PROGRESS | Ledger giữ cả các lượt lỗi và mã thoát. Khớp log với fingerprint và manifest phát hành. |
| 18 · Docs và UML | IN PROGRESS | Báo cáo, backlog, chính sách và hướng dẫn demo V6.1. UML chi tiết của snapshot còn mở. |
| 19 · Gói phát hành | IN PROGRESS | Packager V6.1 có nhóm ZIP và kiểm tra trước đóng gói. |
| 20 · Xác minh archive | IN PROGRESS | Dùng thư mục trích xuất trống. Cài sạch, build, regression và demo từ archive. |
| 21 · Báo cáo | IN PROGRESS | [MASTER_V6_1_FINAL_REPORT.md](MASTER_V6_1_FINAL_REPORT.md) |
| 22 · Gates A–N | HOLD | Trạng thái từng gate trong báo cáo và freeze. |
| 23 · Freeze | HOLD | Có thể lưu fingerprint checkpoint cho audit. Production cần hoàn tất các gate bắt buộc. |

Rollback ứng dụng dùng nhánh `upgrade/nfticket-v6`, manifest deployment V6 đã lưu và backup đúng scope. V5.1 tại `133fbe2` là baseline ổn định riêng. Mỗi bản triển khai contract cần địa chỉ và manifest riêng.
