# NFTicket V6.1 · Hồ sơ ứng viên

**Production HOLD.** V6.1 sửa thứ tự mint theo lô, giảm RPC khi tra cứu đồng thời, áp hạn mức check-in theo ví đã xác thực và mở rộng diễn tập khôi phục. V5.1 và V6 được lưu bằng Git bundle độc lập. Việc xác minh dùng deployment, EVM và MongoDB local riêng. [Checklist theo phase](MASTER_V6_1_TASKS.md) · [Demo](DEMO_README.md)

Source dùng để bàn giao ở commit `e7d28a0`. [Freeze](../RELEASE_FREEZE_V6_1.json) liên kết source và test harness với artifact compiler, ledger và SHA-256 của các tệp evidence. [Tệp thay đổi](evidence/master-v6.1/changed-files.txt)

## Dependency và contract

- Hardhat 2.30.0, Solidity 0.8.28, EVM Cancun, optimizer 200. Baseline cài sạch rồi chạy lại toàn bộ ledger. Audit full trước và sau cùng ghi 0 Critical, 0 High, 3 Moderate, 19 Low. Audit production ghi 0 phát hiện. `npm ls --all` vẫn trả lỗi ở cả hai bản. Ethers 6.17.0 yêu cầu `ws 8.21.0`, Mocha 11.8.0 dưới Hardhat yêu cầu `serialize-javascript ^6.0.2`, solc phụ trợ 0.8.26 yêu cầu `tmp 0.0.33`. Bản đã vá được ghim lần lượt ở 8.23.0, 7.1.4 và 0.2.7. Giữ các bản vá và giữ Gate A là FAIL. Đánh giá lại theo release upstream, chạy clean install, so ABI/EIP-712 và kiểm lại CLI/WebSocket khi đổi toolchain. [Audit baseline](evidence/master-v6.1/baseline-audit/audit-commands.json) · [Audit ứng viên](evidence/master-v6.1/candidate-final-audit/audit-commands.json)
- V2 ghi quyền sở hữu và event mapping cho cả lô trước callback. Test chạy mọi cỡ lô từ 1 đến 10 và đối chiếu rollback ledger, ETH và token ID sau khi receiver từ chối giữa lô. Slither 0.11.6 trên V2 báo 0 Medium/High, 8 Low về timestamp và 2 Informational về hai lời gọi payout. Các luồng thời gian và sự hoàn tác khi chuyển ETH thất bại vẫn cần kiểm tra khi thay đổi nghiệp vụ. [Slither V2](evidence/master-v6.1/slither-v2.json) · [Phân tích và lệnh tái lập](security/SMART_CONTRACT_SECURITY.md)
- Foundry audit profile chạy 10.000 fuzz và 1.000 chuỗi invariant sâu 100, tổng 100.000 lời gọi handler. Sổ độc lập đối chiếu nghĩa vụ, số vé, tiền hoàn và tiền đã rút của hai event với ba ví Buyer. Halmos 0.3.3 chạy hai bài kiểm thật trên EVM bytecode, 104 đường thực thi và 0 counterexample trong miền của hai bài. Z3 kiểm 5 chuyển đổi của mô hình số nguyên. Staff, ERC-1271, nhiều Organizer và toàn bộ trình tự callback nằm ngoài phạm vi Halmos và stateful handler này. [Forge](evidence/master-v6.1/foundry-standard.log) · [Halmos](evidence/master-v6.1/halmos-final.json) · [Z3](evidence/master-v6.1/z3-model.json)
- Chính sách V2 quyết toán theo thời gian. Quyết định liên quan đến sự kiện không diễn ra, tranh chấp và hoàn một phần cần phê duyệt của chủ dự án. [Đánh giá phương án](architecture/EVENT_FAILURE_POLICY_V6_1.md)

## Hiệu năng, phục hồi và vận hành

| Đo local | Kết quả |
| --- | --- |
| Danh sách 12 dòng, 41 event | MongoDB từ 12 truy vấn xuống 1, RPC mẫu đầu giữ ở 28. p95 161 ms xuống 100 ms. [Trước](evidence/master-v6.1/api-baseline.json) · [Sau](evidence/master-v6.1/api-candidate.json) |
| Tìm kiếm, 100 event, 25 worker | p95 cao nhất 4.833 ms xuống 289 ms, RPC từ 6.079–6.086 xuống 450 mỗi lượt 30 mẫu. 0 HTTP 429 và 0 lỗi ở hai lượt sau tối ưu. [Trước khi gom RPC](evidence/master-v6.1/load-load-v61.json) · [Sau](evidence/master-v6.1/load-load-v61-final.json) |
| Tìm kiếm, 1.000 event, 5 worker | Sau lọc metadata trước khi đọc chain, p95 cao nhất 2.068 ms xuống 570 ms, RPC từ 4.134 xuống 488–495 mỗi lượt 10 mẫu. Trang công khai p95 tối đa 119 ms. Không có lỗi. [Trước](evidence/master-v6.1/load-load-1000-v61.json) · [Sau](evidence/master-v6.1/load-load-1000-v61-selective.json) |
| Load cuối, 100 event, tối đa 25 worker | Bao gồm page, search, check-in verify và escrow. p95 tối đa 665 ms, 0 HTTP 429, 0 lỗi. [Raw](evidence/master-v6.1/load-load-v61-selective.json) |
| Stress, 100 event, 50 worker | p95 được phục vụ tối đa 1.019 ms, 51 HTTP 429 và 0 lỗi ngoài limiter. Probe cùng instance trả 200 sau khi cửa sổ giới hạn hết hạn. [Raw](evidence/master-v6.1/load-stress-v61-exact.json) |
| Spike, 100 event, 1 → 50 worker | p95 được phục vụ tối đa 1.240 ms, 56 HTTP 429 và 0 lỗi ngoài limiter. Probe phục hồi trả 200. [Raw](evidence/master-v6.1/load-spike-v61-exact.json) |
| Soak | Page local ở 1 worker, thời gian đo 1800.86 giây, 1782 mẫu, p95 164 ms, khoảng cách mẫu tối đa 1707 ms, 0 lỗi. Lượt 30 phút dùng commit `2b63d4a`. Sau thay đổi riêng trên luồng tìm kiếm và cấu hình container, bản bàn giao có lượt smoke page 60 giây. [30 phút](evidence/master-v6.1/load-soak-v61-exact.json) · [Smoke 60 giây](evidence/master-v6.1/load-soak-v61-release-smoke.json) |
| Backup/restore | 10.000 metadata, 1 event có liên kết và 1 refund được replay. Restore 1.858 ms, tuổi snapshot 5.547 ms trong fixture local. Kiểm khóa/scope sai, file hỏng và target dùng rồi. [Drill](evidence/master-v6.1/recovery-10000.json) |
| Container/monitoring | Build API/web, Compose local sáu container, TLS, health, rotation metrics token và persistence qua restart đạt. Grafana đọc sáu panel từ Prometheus. Cùng stack ảnh cuối xác nhận webhook firing và resolved. [Compose và webhook](evidence/master-v6.1/container-final-drill.json) |

Các phép đo ở loopback cùng EVM/MongoDB trên máy thử. Tìm kiếm theo chuỗi có thể lọc metadata trong scope trước khi xác minh các ứng viên trên chain. Trình đọc so khớp organizer, URI và block hash trước khi trả kết quả. Chuỗi có thể khớp nội dung fallback dùng lượt duyệt đầy đủ. MongoDB vẫn phải đọc metadata liên kết trong scope, nên kết quả 1.000 event chưa xác định công suất ở dataset lớn hơn hoặc qua RPC staging. Bộ đếm check-in đang ở từng process. [Capacity và rate limit](performance/CAPACITY_ANALYSIS.md)

Trivy 0.77.0 quét năm ảnh runtime cuối và ghi 0 Critical. Nginx lên 1.30.8 sau khi gỡ các module tùy chọn không dùng, kết quả web là 0 High. API dùng Node distroless, còn 2 High ở OpenSSL Debian chưa có fixed version trong kết quả quét. Prometheus, Alertmanager và Grafana còn lần lượt 2, 2 và 23 High. Các báo cáo gắn ID ảnh và hash archive dùng để quét. Gate N giữ HOLD. [ID ảnh](evidence/master-v6.1/container-final-images.json) · [API](evidence/master-v6.1/trivy-api-final.json) · [Web](evidence/master-v6.1/trivy-web-final.json) · [Prometheus](evidence/master-v6.1/trivy-prometheus-final.json) · [Alertmanager](evidence/master-v6.1/trivy-alertmanager-final.json) · [Grafana](evidence/master-v6.1/trivy-grafana-final.json)

## Gate A–N

| Gate | Kết luận |
| --- | --- |
| A · Toolchain Security | FAIL, ba range override làm npm ls không hợp lệ. |
| B · Secret Management | PASS LOCAL cho session rotation, metrics token mount và rotation, fail-fast. Staging cần nghiệm thu secret store và lịch rotation. |
| C · Smart Contract V2 | PASS LOCAL cho accounting, callback, hoàn tiền, quyết toán và rút. |
| D · Backup & Disaster Recovery | PASS LOCAL trên 10.000 metadata. Cần lịch, retention và key rotation trên staging. |
| E · Monitoring & Alerting | PASS LOCAL cho scrape, Grafana và vòng đời APIDown. HOLD với metrics backup/escrow/refund và thông báo vận hành thật. |
| F · Performance & Capacity | Đạt SLO trong các profile load local đã ghi. Stress/spike 50 worker có 429 dự kiến và phục hồi. Cần tải lớn hơn, staging và soak đủ thời gian trên fingerprint cuối. |
| G · Automated Security Audit | Có Slither, fuzz, invariant và Halmos trong phạm vi thử. Coverage nhiều role và tương tác phức hợp còn mở. |
| H · Functional Regression | PASS LOCAL. Lượt cuối chạy với Edge đạt cả bản dev, build và financial. Các lần trình duyệt lỗi được giữ theo phiên. |
| I · Release Acceptance | Kết quả xác minh local từ ZIP và manifest nằm trong sidecar đi kèm. Production HOLD. |
| J · Manual & Testnet Acceptance | NOT TESTED, cần MetaMask, camera, hai người/hai thiết bị, mobile, ngắt mạng, Sepolia và HTTPS. |
| K · External Independent Audit | EXTERNAL AUDIT PENDING. |
| L · Production Operations | BLOCKED, chưa nghiệm thu hạ tầng và quyền vận hành môi trường đích. |
| M · Financial Governance | FINANCIAL POLICY DECISION REQUIRED. |
| N · Container & CI Acceptance | PASS LOCAL cho build và runtime. HOLD theo kết quả quét image. GitHub Actions chưa chạy trên remote. |

## Kiểm chứng và bàn giao

[Thư mục evidence](evidence/master-v6.1/) giữ cả lần lỗi và lần chạy lại. Baseline có 189 lượt kiểm thử chính, ứng viên có 194 gồm 40 contract, 47 API, 6 web unit, 45 browser dev, 45 browser build, 2 browser financial, 7 release và 2 preflight. Integration chạy thêm 35 ca. V1 giữ ABI, mã thực thi và EIP-712. Phần CBOR metadata thay đổi theo bytes nguồn ở hai checkout. V2 giữ ABI và thay bytecode mint. [Baseline](evidence/master-v6.1/baseline-regression-retry/regression-commands.json) · [Ứng viên](evidence/master-v6.1/release-source-regression/regression-commands.json) · [Artifact](evidence/master-v6.1/compiled-artifacts.json)

Gói bàn giao phân theo DEMO, SUBMISSION-SOURCE, EVIDENCE, REVIEW, INFRASTRUCTURE, SMART-CONTRACT-AUDIT và DEFENSE. Sidecar ghi kiểm ZIP CRC/SHA, lần cài sạch/rebuild, WebSocket, triển khai thử V1/V2 và demo từ thư mục trích xuất. Hash gói tổng nằm ở file `.zip.sha256` bên ngoài gói. Nhánh `upgrade/nfticket-v6` và Git bundle là nguồn rollback. Chính sách được duyệt, hạ tầng staging, biên bản thiết bị và báo cáo kiểm toán của bên thứ ba là điều kiện đầu vào để xác định production candidate.
