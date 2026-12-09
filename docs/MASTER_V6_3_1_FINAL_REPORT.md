# NFTicket V6.3.1 · Báo cáo nghiệm thu học thuật

**Trạng thái `SANDBOX_ACCEPTANCE_PENDING`.** Ứng viên chỉ vận hành với Hardhat Local 31337 và ETH giả lập. ZIP V6.3.1 cũ vẫn là mốc đối chứng SHA-256 `bc3e20bbc08d3e18125a6485be20141fc3d574e062b77f73dbc47e69dda9b8d3`. Lần này sửa trực tiếp workspace đang phục vụ `localhost:5173` trên ổ D. V4 Solidity và deployment demo giữ cùng danh tính. [Mốc đối chứng](evidence/v6.3.1-completion/handoff-baseline-check.json) · [File thay đổi](evidence/v6.3.1-completion/changed-files.txt) · [Nhật ký nhiệm vụ](V6_3_1_FINAL_COMPLETION_TASKS.md)

## Nghiệp vụ và quyền

- V4 có 16 ca Hardhat chuyên biệt, tăng từ 4. Có ca hai Buyer tranh ghế cuối, hai Staff gửi cùng một proof, giả chữ ký sai EIP-712 domain, rollback checkout giữa batch, nhận ETH thất bại, và Safe bị đổi threshold hoặc bật module. [Hardhat](evidence/v6.3.1-completion/v4-contract-expanded.stdout.log)
- Chrome tạo sự kiện có metadata, mua và check-in, hủy rồi hoàn tiền, hoàn 30% và 100%, bác khiếu nại theo 0%, timeout và rút doanh thu. Một chữ ký bị chặn; hai chữ ký trên cùng đề xuất mới thực thi. Trước/sau có trạng thái hợp đồng, projection MongoDB và receipt theo block. G gồm cấm đọc hồ sơ và bằng chứng ở API, ẩn duyệt đối với ví ngoài hội đồng. Ca quyền ghi bị từ chối nằm trong Hardhat/API. [Luồng V4](evidence/v6.3.1-completion/financial-final.stdout.log) · [Receipts](evidence/v6.3.1-completion/financial-final/financial-receipts.json)
- Trọng tài có danh sách nhiều sự kiện, tìm và lọc trạng thái, phân trang, deadline và thông tin quorum theo đúng nonce Safe. Web đọc quyền người ký từ Safe hiện tại. Test API trên 12 sự kiện, 11 hồ sơ đối chiếu thứ tự, phân trang, tìm metadata, chuyển phase và 403 ngoài Safe. Buyer và Organizer vẫn dùng các màn hình vé, hoàn tiền, lịch sử và sổ escrow hiện có. [Danh sách](evidence/v6.3.1-completion/financial-final/v4-arbitrator-case-list.png) · [Quyết định](evidence/v6.3.1-completion/financial-final/v4-arbitrator-resolution.png) · [Phân trang và tìm kiếm](evidence/v6.3.1-completion/governance-list-pagination.json)
- Timeout giữ chính sách trong V4. Test hai Buyer xác nhận một khiếu nại hợp lệ có thể giữ doanh thu của toàn sự kiện rồi mở hoàn 100% cho mọi entitlement. Mỗi chủ vé vẫn phải claim riêng. Phương án theo entitlement, phân xử dự phòng và fallback đã định sẵn được đối chiếu trong phần giới hạn. [Phân tích học thuật](ACADEMIC_LIMITATIONS_V6_3_1.md)

## Kiểm thử contract và vận hành

- Foundry chạy 10.000 mẫu fuzz và 1.000 invariant ở depth 100. Mô hình độc lập giữ 2 Organizer, 3 Buyer, 2 Staff, approved operator và outsider, cùng ownership, nonce, doanh thu, escrow và khoản rút theo từng event. Test xâu chuỗi xác minh hành động đạt được, ngoài thống kê số lệnh handler. Mô hình dùng court stub và bộ Safe thực tế chạy riêng. [Foundry](evidence/v6.3.1-completion/forge-audit.stdout.log)
- Halmos/Yices đạt 6 thuộc tính đầu vào bị ràng buộc. Proof toàn miền 0–10.000 điểm cơ bản dùng một vé giá cố định 101 wei và 28 đường. Ca riêng kiểm settlement sớm, double refund, quyền rút và purchase limit. Kết quả chưa bao phủ toàn bộ callback, actor hoặc tổ hợp Safe. Slither xếp 13 Low và 2 Informational vào nhóm file V4/core, cùng 2 High và 2 Medium trong nhóm fixture kiểm thử. Kết quả dependencies, legacy và file gốc được giữ riêng. [Halmos](evidence/v6.3.1-completion/halmos-v4.json) · [Slither raw](evidence/v6.3.1-completion/slither-v4.json) · [Phân nhóm Slither](evidence/v6.3.1-completion/slither-scope.json)
- Indexer có khóa MongoDB ghi đa số theo scope. Writer thứ hai đợi cursor canonical; marker còn lại sau crash ngăn takeover tự động cho đến khi người vận hành xác nhận writer đã dừng. Test hai indexer kiểm duy nhất một EventCreated. Bộ API kiểm reorg, projection và recovery của fixture. Startup khóa loopback, xác minh PID và thử marker bỏ lại cùng marker còn chủ. [Indexer](evidence/v6.3.1-completion/regression-final/test.stdout.log) · [Startup](evidence/v6.3.1-completion/start-lock.stdout.log)
- Promtool xác minh 19 rules. Pipeline Prometheus → Alertmanager → receiver ghi firing và resolved của cả tám cảnh báo mới bằng metric fixture. Backup job thực tế ghi trạng thái thành công/thất bại, chạy định kỳ, thử rotated key và restore 1.000 metadata. Kiểm thử lỗi RPC ở bước xác minh receipt ghi đủ ba lỗi cho mỗi loại refund, settlement và withdrawal, bỏ qua ca 409. Limiter và indexer cũng ghi fault có kiểm soát và phục hồi. Các phép đo nguồn và delivery chạy ở những fixture độc lập. [Delivery](evidence/v6.3.1-completion/alert-delivery.json) · [Backup và restore](evidence/v6.3.1-completion/recovery-drill.json) · [Fault nguồn metric](evidence/v6.3.1-completion/actual-monitor-metric-faults.json)

## Hiệu năng và container

| Phạm vi | P95 cao nhất trước | P95 cao nhất sau | Kết quả |
|---|---:|---:|---|
| Filter, 100 event, 25 worker | 546 ms | 151 ms | 60/60 HTTP 200 trong cả hai lần |
| Dashboard, 100 event, 25 worker | 652 ms | 306 ms | 60/60 HTTP 200 trong cả hai lần |
| Staff, 100 event, 25 worker | 2.464 ms | 135 ms | 60/60 HTTP 200 trong cả hai lần |
| Tìm kiếm 1.000 event, 25 worker | 1.126 ms | 331 ms | Bật index, 60/60 HTTP 200 |
| Tìm kiếm 10.000 event, 10 worker | 4.039 ms | 777 ms | Bật index, 60/60 HTTP 200 |
| Tìm kiếm 10.000 event, 25 worker | 28.685 ms | 1.504 ms | Bật index, SLO 1.000 ms còn vượt; khi tắt index có 1 timeout |

Dataset 10.000 gồm event được ghi thực trên Hardhat của fixture. Các worker ở cùng máy chạy với cấu hình và workload đã ghi trong evidence. Đo theo mỗi nhóm truy vấn. Các ảnh, benchmark và kiểm thử độc lập có thể cùng dùng tài nguyên host. Snapshot chain theo block hash giảm RPC lặp. Khi block thay đổi, Staff đọc lại quyền. Giao dịch check-in vẫn xác minh quyền tại thời điểm thao tác. [Số liệu trước/sau](evidence/v6.3.1-completion/performance-comparison.json)

Soak đọc ứng viên chạy 30,08 phút với 2 worker, 3.583 yêu cầu và 12 workload, 0 lỗi, 0 HTTP 429. P95 cao nhất theo endpoint 525 ms. Đối chiếu escrow trước/sau khớp. Các thao tác ghi được xác minh riêng ở đầu/cuối bài đo. Spike xác minh QR 100 worker có 146 lượt limiter, 0 lỗi ngoài limiter trong nhóm stress/spike, probe phục hồi đều HTTP 200. [Soak](evidence/v6.3.1-completion/soak-summary.json) · [Stress](evidence/v6.3.1-completion/final-performance/load-completion-stress-escrow.json) · [Spike](evidence/v6.3.1-completion/final-performance/load-completion-spike-qr.json)

MongoDB explain tách riêng cho thấy truy vấn phổ biến vẫn xét 10.000 document dù index giảm số ứng viên trả về. [Explain](evidence/v6.3.1-completion/search-explain-10000.json)

- Baseline stack sáu image có 31 High và 0 Critical. Overlay Grafana đã ghim image local được rebuild từ base upstream, có 16 High thay vì 23 và qua smoke auth, dashboard, datasource và restart persistence. Stack sáu image với overlay còn 24 High. Hai image fixture MongoDB và Hardhat/build có 8 Critical và 110 High tính riêng. Giữ Gate O HOLD. [Stack](evidence/v6.3.1-completion/container-images/summary.json) · [Overlay](evidence/v6.3.1-completion/grafana-patched-scan/summary.json) · [Smoke](evidence/v6.3.1-completion/grafana-patched-smoke.json) · [Image của Compose](evidence/v6.3.1-completion/hardened-compose-image.json)
- Toolchain còn ba override có range khai báo không khớp. Registry xác nhận ethers 6.17.0 ghim ws 8.21.0 và solc 0.8.39 vẫn ghim tmp 0.2.6. Mocha 12.0.3 hỗ trợ serialize-javascript 7.x, Hardhat 2.30.0 còn yêu cầu Mocha 11.x cho runner nội bộ. Giữ toolchain ứng viên đã kiểm thử. [Registry](evidence/v6.3.1-completion/dependency-registry.json) · [Runtime audit](evidence/v6.3.1-completion/current-dependencies/audit-production.stdout.log)

## Nghiệm thu trên máy người dùng

- Buyer #1 đã xác nhận thật qua MetaMask theo báo cáo của người dùng. Đọc lại receipt block 12, xác minh NFT #2 thuộc Buyer, giá 0,005 ETH giả lập, cùng Hardhat instance. [On-chain](evidence/v6.3.1-completion/live-metamask-purchase.json)
- Camera Acer 640×480 mở được trên secure context và bộ giải mã của ứng dụng đã đọc mã từ màn hình thứ hai. Không lưu frame. Việc ký EIP-712 qua popup thật và sử dụng Staff trên laptop thứ hai được theo dõi riêng. [Camera](evidence/v6.3.1-completion/physical-camera-second-screen.json) · [Lần thử bằng proof V4](evidence/v6.3.1-completion/physical-camera-v4-ticket.json) · [Nghiệm thu local](REAL_LOCAL_ACCEPTANCE_V6_3_1.md)
- Chrome desktop/mobile đã chờ metadata, font và ảnh rồi mới chụp. Banner vàng thường trực đã bỏ, cảnh báo khi sai mạng vẫn giữ. [Ảnh kiểm tra](evidence/v6.3.1-completion/public-browser/checks.json)

## Regression gói SOURCE

Có 245 kết quả regression chính. Gồm 71 contract, 54 API, 6 frontend unit, 47 browser dev, 47 browser built, 2 financial V2, 9 financial V4, 7 release check và 2 demo preflight. Tăng 20 so với baseline 225 nhờ 12 ca contract V4, 1 ca writer và 7 kết quả browser V4. Integration chạy riêng và không cộng lặp. Foundry fuzz, invariant và Halmos cũng có ledger riêng. [Ledger](evidence/v6.3.1-completion/regression-final/regression-commands.json)

## Gate A–P

| Gate | Trạng thái |
|---|---|
| A | PARTIAL. npm strict dependency tree còn ba override |
| B | Kiểm quét secret theo sidecar của gói đã xác minh |
| C | VERIFIED LOCAL trong phạm vi Hardhat, vòng đời tài chính và Safe đã chạy |
| D | PARTIAL. Restore V4 và drill backup local đạt. Diễn tập off-host còn mở |
| E | PARTIAL. 8/8 rule mới có firing/resolved qua pipeline fixture. Fault ở tầng metric và delivery đã chạy ở các fixture độc lập |
| F | PARTIAL. Search 10.000 event ở 25 worker vượt p95; so sánh workload và escrow theo log |
| G | PARTIAL. Foundry, Halmos và Slither đã chạy. Phạm vi proof được ràng buộc |
| H | VERIFIED. 12/12 bước trong gói SOURCE giải nén sạch. |
| I | Theo CRC, SHA-256, manifest và clean archive verification |
| J | PARTIAL. MetaMask mua vé có receipt. Camera quét vật lý có evidence. Staff qua laptop thứ hai còn mở |
| K | OUT OF SCOPE. Kiểm toán độc lập thương mại |
| L | VERIFIED LOCAL trong phạm vi demo chạy và startup đã kiểm tra |
| M | VERIFIED LOCAL trong phạm vi các kịch bản nghiệp vụ tài chính đã chạy trên sandbox |
| N | PARTIAL. Build container local và cấu hình đã kiểm, CI remote chưa nghiệm thu |
| O | HOLD. Còn High ở stack và Critical trong image fixture |
| P | PARTIAL. Khóa ghi, cursor và restart được kiểm tra. Reset writer crash phải được xác minh thủ công |

[Đối chiếu 15 vấn đề](LECTURER_REVIEW_REMEDIATION_V6_3_1.md) · [Fingerprint ứng viên](evidence/v6.3.1-completion/candidate-final.json)
