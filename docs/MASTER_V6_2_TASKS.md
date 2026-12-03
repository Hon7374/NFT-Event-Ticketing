# NFTicket V6.2 — Theo dõi triển khai

Nhánh thực hiện: `upgrade/nfticket-v6.2`. Baseline làm việc: `5d650fff61bc6c50e7c4c5cd06ac0c2d1aef6a75`. Hồ sơ freeze V6.1 vẫn tham chiếu `e7d28a0`; hai mốc có phạm vi khác nhau. Worktree baseline: `D:/NFTicket-v62-baseline-5d650ff`.

| Mốc | Trạng thái | Điều kiện đóng |
|---|---|---|
| M0 — Bảo toàn và baseline | Đã tái lập kiểm thử local | Bundle đã qua `git bundle verify`. Đã lưu fingerprint, kết quả baseline và lần chạy lại browser trên Edge. |
| M1 — Container | HOLD | Docker đã chạy từ ổ D. API, web và Grafana đã build và quét. Grafana giảm 7 High, còn 16. API còn 2 High. |
| M2 — Dependency | Một phần | Clean install đạt. Cây dependency exit 0 bằng npm 11.21.3 và exit 1 bằng npm trong lần audit đầu. Override ở các package cha vẫn cần đánh giá. |
| M3–M5 — Chính sách, multisig và contract | Prototype local | 3 ca prototype trong tổng số 43 ca contract. Chính sách chính thức, multisig thật và audit nâng cao còn mở. |
| M6–M7 — Truy vấn và nhiều replica | Một phần | Index tìm kiếm và explain plan đã thử với MongoDB thật. Tải mục tiêu, limiter phân tán và an toàn nhiều replica còn mở. |
| M8–M10 — Monitoring, backup và CI | Một phần | APIDown firing/resolved, metrics token rotation, hai lượt backup tự động và khôi phục đã đạt local. Cảnh báo nghiệp vụ, lưu trữ ngoài máy và CI remote còn mở. |
| M11–M12 — Hiệu năng và regression | Đạt trong phạm vi local | Soak V3 hỗn hợp 30 phút và regression từ bản giải nén đạt. Còn chạy load hỗn hợp tại môi trường mục tiêu và kiểm thử nhiều replica. |
| M13 — Bàn giao | Gói checkpoint đã kiểm tra | Clean install/build/test/demo từ archive đạt. Final freeze chờ các gate còn mở. |

## Bảo toàn và khôi phục

Bundle cục bộ `D:/NFTicket-v62-baseline-5d650ff/.local/v6.1-before-v6.2.bundle` chứa trọn lịch sử hai nhánh V6 và V6.1. SHA-256 `d4b131a79cce94f9cb2bdeaeb09b9dd65e3336905e04109754e2de6db42d3184`. Worktree baseline chạy test với dịch vụ thử nghiệm riêng. Dùng nhánh `upgrade/nfticket-v6.1` hoặc bundle để quay lại source trước V6.2.

## Container

- Scan lịch sử và lần quét lại archive khớp SHA-256 cùng ghi 29 phát hiện High thuộc 11 mã lỗ hổng, 0 Critical. Xem [inventory](evidence/master-v6.2/historical-container-inventory.json) và [kết quả quét lại](evidence/master-v6.2/archived-container-rescan.json). Raw log và SBOM lưu trong `.local/v62-archived-images`.
- `infra/Dockerfile.grafana` là phương án thử từ image ghim digest, nâng gói Alpine đang cài và trả runtime về UID 472. Compose vẫn dùng image cũ trong khi phương án thử chờ xác minh. Các dependency biên dịch vào Grafana hoặc plugin cần được đánh giá riêng.
- `scripts/v62-scan-images.mjs` xuất bằng chứng từ image ID, lưu kết quả Trivy, SBOM, metadata phiên bản và mã thoát. Thư mục đầu ra nên nằm trong `.local` vì chứa cả image archive và cache scanner.

| Image | High đã tái hiện | Hướng xử lý |
|---|---:|---|
| API | 2 | Hai finding libssl3t64 chưa có fixed version trong nguồn scan đã dùng. Distroless nonroot hiện trỏ cùng digest. |
| Web | 0 | Giữ cấu hình đã có rồi quét image mới khi build được. |
| Prometheus | 2 | Finding x/net trong hai target binary. Tag latest được kiểm tra trỏ cùng digest. |
| Alertmanager | 2 | Finding x/net trong hai target binary. Bản phát hành upstream được kiểm tra vẫn là 0.35.1. |
| Grafana | 23 | Có 7 finding từ Alpine. 16 finding còn lại thuộc dependency nhúng, cần artefact upstream hoặc rebuild có kiểm soát. |

Lỗi Docker 500 trước đây xảy ra khi ổ C hết dung lượng. Sau khi chuyển VHDX sang D, API và web build được với npm retry có giới hạn. Grafana dùng builder sạch để xử lý lỗi snapshot. Lần quét image Grafana đã nâng package giảm 7 phát hiện Alpine. Cấu hình Compose chính vẫn ghim image gốc cho tới khi chọn candidate triển khai.

[Báo cáo checkpoint](MASTER_V6_2_CHECKPOINT.md) ghi rõ phạm vi của prototype và chứng cứ V6.2 hiện có.

## Kiểm thử sau khi chuyển sang ổ D

- Soak V3 với index bật, 100 sự kiện và một worker có 1.784 yêu cầu trên 11 đường đọc trong 1.802 giây tải. Không có lỗi hay HTTP 429. Đối chiếu escrow, số dư và nghĩa vụ trước/sau đạt. [Raw soak](evidence/master-v6.2/soak-v3-load.json)
- Container runtime dùng các image đã quét, xác minh HTTPS, vòng đời APIDown, Grafana và metrics token rotation trên fixture local. [Bài chạy container](evidence/master-v6.2/container/runtime-drill-indexed.json)
- Bài phục hồi 100 bản ghi có hai lần backup định kỳ cách nhau khoảng 61 giây, hai key thử, kiểm tra khóa sai, overlap và retention. [Bài phục hồi](evidence/master-v6.2/backup-recovery-periodic.json)
- Soak đo API local, không kèm việc dừng/khởi động replica, backup song song hay tài chính ghi đồng thời. Chưa đóng Gate F trong phạm vi hạ tầng mục tiêu và Gate P.

## Baseline và dependency

[Baseline](evidence/master-v6.2/baseline.json) ghi commit, fingerprint compiler, schema, ABI, bytecode và tham chiếu raw log từng lệnh. Test baseline dùng Hardhat và MongoDB thử nghiệm. Clean install, compile, typecheck, lint, test, build, integration, browser financial, release và preflight đã trả mã 0. Chrome mặc định có lỗi tải QR `download.path: canceled`. Lần chạy trên Edge, với thư mục tạm trên ổ D, đạt 47/47 lượt kiểm tra ở browser dev và 47/47 ở browser built. Các lần lỗi và chạy lại được giữ riêng trong manifest.

Full audit có 0 Critical, 0 High, 3 Moderate và 19 Low. Production audit có 0 phát hiện. npm 11.21.3 cho exit 0 trên cùng dependency tree khi chạy lệnh CI ghim phiên bản. Registry vẫn báo ethers 6.17.0 yêu cầu ws 8.21.0, Hardhat 2.30.0 yêu cầu solc 0.8.26 và Hardhat 3.24.0 dùng Zod 3. Chưa có đánh giá chuyển toolchain đạt đầy đủ tiêu chí.

Chính sách tài chính dùng chính thức cần phê duyệt. Staging, nghiệm thu thiết bị và kiểm toán bên thứ ba cần bằng chứng từ môi trường hoặc reviewer tương ứng. Trạng thái phát hành hiện tại: **PRODUCTION HOLD**.
