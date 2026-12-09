# NFTicket V6 · Báo cáo ứng viên

**Phát hành production đang HOLD.** V6 có deployment contract mới, các thao tác hủy, hoàn và quyết toán, API/Indexer/UI tương thích V1/V2, secret mounts, backup mã hóa và cấu hình giám sát staging. Kết quả kiểm thử cục bộ và nghiệm thu vận hành có phạm vi khác nhau.

## V5.1 và toolchain

V5.1 Stable bắt đầu tại `133fbe22e6d4bc66b20deb070159fd6c44cc1112` trên `main`. Bản Git bundle và ZIP độc lập có manifest SHA-256 cho 837 file. Đối chiếu với manifest freeze lịch sử có 39 file trùng byte, 62 file trùng sau chuẩn hóa newline và `.gitignore` khác nội dung. Fingerprint baseline mới lấy từ đúng archive đã trích. ABI canonical V1 trùng báo cáo freeze. [Manifest và artifact](evidence/master-v6/v5.1-preservation).

Audit mới trên V5.1 báo 1 Critical, 10 High, 3 Moderate và 1 Low. Audit production có 2 High. Hardhat 3.24.0 vẫn kéo Zod 3. Hardhat 2.30.0 dùng bộ plugin riêng và giữ ABI, compiler, EIP-712 và bytecode thực thi V1. Metadata bytecode có khác do đường dẫn nguồn compiler. Lock tái tạo báo 0 Critical và 0 High, 3 Moderate và 19 Low. Audit production báo 0 phát hiện. [Ma trận và lý do](security/HARDHAT_MIGRATION.md).

## Kiến trúc và nghiệp vụ

- [Contract V2](architecture/SMART_CONTRACT_V2.md), [vòng đời](architecture/EVENT_LIFECYCLE.md), [ADR hoàn tiền](architecture/REFUND_POLICY.md) và [tương thích deployment](architecture/CONTRACT_MIGRATION.md).
- [Kế toán escrow](architecture/ESCROW_ACCOUNTING.md) và [mô hình rủi ro](security/SMART_CONTRACT_SECURITY.md). Organizer hủy trước giờ mở check-in. Chủ vé nhận giá mua on-chain một lần. Quyết toán mở rút sau khi check-in kết thúc. Backend và indexer không nắm giữ quyền ký hoặc quyết định nghĩa vụ.
- API đọc `getEventFinancials`, refund status và receipt. Indexer lưu log xác nhận theo scope và tái tạo sau reorg. React giữ bố cục V5.1, thêm thanh tác vụ cho Organizer và Buyer. QR PNG, JPEG/WebP, camera và bảo vệ callback tiếp tục dùng quy trình hiện hành.
- [Quản lý thông tin xác thực](security/SECRET_MANAGEMENT.md), [sao lưu](operations/BACKUP_POLICY.md), [phục hồi](operations/RESTORE_RUNBOOK.md) và [giám sát](operations/MONITORING.md). Snapshot dựa trên replica set. V6 chọn trạng thái `SESSION_GENERATION` để xoay phiên và tách credential theo môi trường.
- [Kịch bản và SLO tải](performance/CAPACITY_ANALYSIS.md). Workload dùng EVM và MongoDB local thật với tài khoản test. Không dùng kết quả localhost để ước lượng năng lực production.

## Gate A–L

| Gate | Trạng thái và phạm vi |
| --- | --- |
| A · Toolchain | Audit đạt 0 Critical và 0 High cả full lẫn production. `npm ls` còn 3 cảnh báo range do override. Clean install, kiểm CLI và WebSocket nằm trong ledger. |
| B · Secrets | Kiểm thử local cho fail-fast, mount và rotation. Cần nghiệm thu credential staging, scan gói cuối và kho bí mật. |
| C · Contract V2 | PASS LOCAL cho các ca tài chính trong suite Hardhat và kiểm tra tích hợp API. Review đa lớp được đánh giá ở G và K. |
| D · Backup | PASS LOCAL. Restore metadata và replay log V2 mất 1.412 giây trong diễn tập nhỏ. Tuổi snapshot 12.058 giây. [Số đo](operations/RPO_RTO_REPORT.md). |
| E · Monitoring | Kiểm endpoint metrics kiểm soát truy cập ở local. Compose, Grafana và alert firing/recovery cần môi trường chạy. |
| F · Capacity | FAIL theo SLO đã đặt. p95 danh sách chạm 1.430 giây ở 25 worker, 5.631 giây trong stress. Soak thu được 1.072 mẫu và 1 HTTP 503, có khoảng trống. [Load](performance/LOAD_TEST_REPORT.md) · [Stress](performance/STRESS_TEST_REPORT.md) · [Spike](performance/SPIKE_TEST_REPORT.md) · [Soak](performance/SOAK_TEST_REPORT.md). |
| G · Automated security | HOLD. Slither, Forge và Z3 có kết quả. Cần tiếp tục review cảnh báo Medium và hoàn tất phân tích biểu tượng ở mức bytecode. [Audit](security/SMART_CONTRACT_SECURITY.md). |
| H · Hồi quy | Suite local bao gồm V1, QR và E2E tài chính V2. Xem kết quả trên đúng source archive trong sidecar. Nghiệm thu thiết bị ở Gate J. |
| I · Release | Xem sidecar SHA/CRC, clean install/build/test từ ZIP đầu ra. Candidate có gate pending theo bảng này. |
| J · Manual/testnet | NOT TESTED. MetaMask thật, camera thật, hai thiết bị, mobile, network interruption, Sepolia và public HTTPS cần operator. |
| K · External audit | EXTERNAL AUDIT PENDING. |
| L · Production operations | BLOCKED. Cần hạ tầng mục tiêu, quyền truy cập, quy trình bàn giao vận hành và risk acceptance. |

## Evidence và giới hạn

Mỗi lượt có command, cwd, UTC, exit code, fingerprint và SHA trong `docs/evidence/master-v6`. Lượt tải MongoDB qua npm wrapper bị reset kết nối. Lượt retry dùng binary 8.0.17 từ archive chính thức và kiểm CRC. Browser ghi lỗi xung đột cổng, lỗi mất notification receipt và lỗi thay network trong lúc chờ receipt. Candidate dùng polling có kiểm chain context, receipt canonical và nội dung giao dịch thay thế. Khi receipt thành công, tác vụ đồng bộ lịch sử chạy độc lập với khóa gửi giao dịch tiếp theo. Các log lỗi được giữ trong phiên tương ứng.

Không có công cụ Docker trên máy nghiệm thu. Secret store thật, triển khai HTTPS, lịch backup, alert delivery và kiểm toán độc lập cần môi trường đích. Mã V6 là candidate và trạng thái release freeze vẫn HOLD. V5.1 Stable là rollback.
