# NFTicket — hồ sơ khôi phục và bàn giao

Tiến độ theo từng phase và các điều kiện nghiệm thu đang mở nằm trong [bảng V6.1](docs/MASTER_V6_1_TASKS.md).

## Tiến độ V6

- V6.0 · Git bundle, ZIP và SHA-256 V5.1, baseline từ archive, thử Hardhat 3.24.0 và 2.30.0. [So sánh](docs/security/HARDHAT_MIGRATION.md).
- V6.1 · Kiểm cấu hình lúc khởi động, mount secret, log và đổi session generation. [Chính sách](docs/security/SECRET_MANAGEMENT.md).
- V6.2–V6.3 · Hợp đồng V2 và tích hợp API, Indexer, React. Test Solidity, API tài chính và reorg có kết quả local. [Thiết kế](docs/architecture/SMART_CONTRACT_V2.md).
- V6.4–V6.6 · CLI sao lưu và restore, cấu hình staging, metrics và các profile tải. [Phục hồi](docs/operations/RESTORE_RUNBOOK.md) và [phạm vi tải](docs/performance/CAPACITY_ANALYSIS.md).
- V6.7–V6.9 · Xem các gate, kết quả công cụ, tình trạng manual/testnet và bàn giao ở [báo cáo V6](docs/MASTER_V6_FINAL_REPORT.md).

## V5.1 · QR ảnh và camera

### Theo dõi V5.1

- [x] Sao lưu và chạy lại baseline V5-QR.
- [x] Kiểm tra QR-E2E-01 đến 13 ở dev và production build, đối chiếu receipt và chạy ba lượt process trên fingerprint cuối.
- [x] Đọc dependency audit và ghi manifest mã ứng viên. Kết quả hậu đóng gói ở verification sidecar.
- [ ] Strict security còn advisory dev mức High.
- [ ] MetaMask, camera, hai người/hai thiết bị, mobile và public network còn chờ bằng chứng V5.1.

Đối chiếu từng gate, phạm vi và hồ sơ còn thiếu trong [báo cáo hiện hành](docs/MASTER_V5_1_FINAL_REPORT.md). Nghiệm thu vật lý và public cần bằng chứng riêng.


**Lịch sử V5-QR.** [Phạm vi và kết quả ở thời điểm đó](docs/REVIEW_V5_QR.md). Các mục V5 bên dưới thuộc lần đóng băng trước.

## Nghiệm thu V5

[x] Đối chiếu 99 file, chạy ba lượt process, 155 lượt ca, audit và đối chiếu benchmark. [ ] Gate C còn HIGH. [ ] Human signoff và deployment công khai đang mở. Gate D/F và giờ đóng băng được quyết định bằng sidecar sau khi kiểm tra ZIP. [Báo cáo V5](docs/MASTER_V5_FINAL_REPORT.md).


## V4 · 27/11/2026

- [x] Sao lưu công khai độc lập, xác minh lại V3 và chạy baseline bằng dịch vụ cô lập.
- [x] Thử sửa dependency theo phiên bản tương thích, rà soát readiness, shutdown, indexer và giao diện khi giao dịch thua.
- [x] Ghi log ba vòng hồi quy và bảng benchmark trước/sau. Trạng thái kiểm chứng bốn ZIP do verification sidecar ghi sau khi giải nén.
- [ ] Đóng advisory HIGH trong full audit và thu hồ sơ thiết bị thật, hai người độc lập, Sepolia, HTTPS.

Xem [báo cáo V4](docs/MASTER_V4_FINAL_REPORT.md) và [chỉ mục minh chứng](docs/EVIDENCE_INDEX.md).

## Master V3 · 27/11/2026

Đã lưu bản sao độc lập, chạy baseline, kiểm tra contract và sửa phần readiness, indexer, RPC và đóng gói. Nhật ký lệnh và kết luận cho 20 giai đoạn nằm trong [báo cáo V3](docs/MASTER_V3_FINAL_REPORT.md). Baseline 130/130 và mã cuối 137/137 ca tự động. Gate HIGH toàn bộ toolchain đang HOLD. Xem verification ngoài ZIP để biết kết quả trên đúng archive. Các mục bên dưới thuộc đợt khôi phục 24/11.

Phiên `20261124T005142Z`. Workspace không có Git repository. Trước khi sửa đã sao lưu và đối chiếu SHA-256 của 762 tệp công khai ở `D:\NFTicket-Restoration-Checks\20261124T005142Z\baseline`. Mã sản phẩm, test và dữ liệu lịch sử được kiểm kê trước; không reset MongoDB hay blockchain gốc. Checkout, MongoDB và Hardhat EVM dùng để xác minh là độc lập.

| Giai đoạn | Kết quả và bằng chứng |
| --- | --- |
| Kiểm kê và bảo vệ workspace | PASS — baseline 762 file, không có file baseline bị xóa; [`scope-change.json`](docs/evidence/restoration/20261124T005142Z/scope-change.json) |
| Hồi quy API | PASS — 31/31, gồm năm hồi quy mới; [`api-014630.log`](docs/evidence/restoration/20261124T005142Z/workspace-final/api-014630.log) |
| Typecheck, ESLint và Hardhat | PASS — ledger có lệnh, UTC, exit code và SHA-256 log |
| UML và tài liệu | PASS — 10 PUML, 10 SVG, 10 PNG; tài liệu liên kết được xác minh |
| Dependencies | PASS — `npm ci`, dependency tree và Hardhat plugin resolution |
| Bộ test sản phẩm | PASS — 130/130 assertion; chi tiết trong [`FINAL_RESTORATION_TEST_REPORT.md`](docs/FINAL_RESTORATION_TEST_REPORT.md) |
| Ba gói bàn giao | PASS — DEMO 71 file, SOURCE 157 file, EVIDENCE 691 file; manifest riêng |
| Giải nén, hash và security scan | PASS — không thiếu/thừa/duplicate/sai hash; OCR 202 PNG; sidecar của release mới nhất |
| Clean rebuild từ ZIP | PASS — npm ci, build, typecheck, lint, tests và E2E từ SOURCE; cài/build/demo từ DEMO |
| Demo kỹ thuật | PASS — chain 31337 và MongoDB cô lập, `demo:check`, seed và Chromium xác nhận ba sự kiện |

- [x] 1. Kiểm kê, sao lưu và đối chiếu baseline.
- [x] 2. Bổ sung kiểm tra hồi quy API và xác minh outage/recovery.
- [x] 3. Kiểm tra typecheck, ESLint, dependencies và cấu hình Hardhat.
- [x] 4. Đối chiếu code và render đủ 10 sơ đồ UML.
- [x] 5. Rà soát tài liệu, link và chỉ mục evidence.
- [x] 6. Rà soát dependency trùng và dependency tree.
- [x] 7. Chạy tests và lưu log có thời gian, exit code, hash.
- [x] 8. Tạo ba gói DEMO, SUBMISSION-SOURCE và EVIDENCE.
- [x] 9. Giải nén độc lập, kiểm tra manifest, cài sạch và chạy tests/build từ ZIP.
- [x] 10. Xác minh demo kỹ thuật trên dịch vụ cô lập và kiểm tra luồng trong Chromium.

MetaMask Extension thật, camera vật lý và signoff của hai người độc lập không được chạy lại trong phiên này: **NOT TESTED**. Các bản ghi nghiệm thu cũ được bảo toàn, không chuyển thành kết quả mới.

## Nhật ký Master Prompt V2


Phiên `20261114-234712`. Backup `D:\NFTicket-Optimization-Backups\20261114-234712`; [TASKS cũ](docs/history/pre-v2/TASKS.md.txt) giữ nguyên. [Ledger hiện hành](docs/evidence/optimization/latest.json) khóa hash bản đã test.

- [x] 1. Audit/backup645file công khai, manifest SHA và inventory; không có Git repository.
- [x] 2. AST/import/CLI/route/ABI/deploy review; bỏ toolbox dư37 lock entries,0 đổi version còn lại.
- [x] 3. Đo frontend; giữ nguyên source/bundle/UX ổn định, không tuyên bố tăng tốc thiếu số liệu.
- [x] 4. API unfiltered pagination/request-local event view;26 API tests và benchmark thật.
- [x] 5. Review Solidity/EIP-712,32 tests và gas receipt; contract/ABI/schema giữ byte.
- [x] 6. 8 script audit chuyển history có hash;4 wrapper hợp nhất vào checks/release,3 release safety tests.
- [x] 7. 15 tài liệu chuẩn và báo cáo V2; snapshot 34 file lịch sử giữ nguyên.
- [x] 8. Trạng thái MetaMask/camera/Chrome đúng phạm vi; checklist two-human NOT TESTED.
- [x] 9. Clean npm ci/compile/typecheck/lint/build;123 regression PASS;demo:check/demo READY.
- [x] 10. So sánh code/deps/bundle/API/gas; công bố latency lab/frontend không nhanh hơn và 18 dev advisory.
- [x] 11. Hai ZIP ứng viên đã giải nén, manifest/link/scan khớp; npm ci/build/typecheck + 32 contract/6 frontend/2 preflight từ ZIP exit 0. [Bằng chứng ứng viên](docs/evidence/optimization/20261114-234712/candidate-zip-verification.json). Sau chốt hồ sơ, gói được tạo và xác minh lại; hash/OCR/clean build của chính ZIP xuất bản đọc ở sidecar bên ngoài.
- [x] 12. Đối chiếu 12 chức năng EPU,10 UML và demo 10–15 phút; [review](docs/OPTIMIZED_FINAL_REVIEW.md).

- [ ] Human signoff hai người: **NOT TESTED**; không đánh dấu dựa trên race tự động.
- [ ] Chrome cá nhân / vòng thiết bị vật lý mới V2: **NOT TESTED**, giữ 19 technical PASS lịch sử riêng.
