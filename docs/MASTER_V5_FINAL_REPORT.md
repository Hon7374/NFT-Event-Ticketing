# NFTicket · Báo cáo nghiệm thu V5

**Lịch sử.** Số liệu bên dưới thuộc phiên bản ghi trong tiêu đề. [Kết quả và phạm vi V5.1](MASTER_V5_1_FINAL_REPORT.md).

## 1. Executive summary

Ứng viên V5 giữ nguyên 99 file đã chạy ở release V4. Ba lượt harness process trên cùng fingerprint và 155 lượt ca tự động đạt trong môi trường local. Audit full còn HIGH. Kết quả trên thiết bị và các quyết định sau khi đóng ZIP đọc riêng trong phiếu và sidecar. Dùng REVIEW để gửi hội đồng.

## 2. Baseline V4

Bốn ZIP V4 và sidecar được sao lưu độc lập. [Candidate](evidence/master-v5/candidate.json) có SHA/size từng ZIP. Đã kiểm SHA của 8 mục trong danh sách checksums lịch sử. Bản sao sạch acceptance tách khỏi dữ liệu vận hành. Không có Git commit trong workspace. V4 ghi nhận 155 lượt ca, process run trước lượt release, benchmark local và audit 0 Critical/8 High. [Báo cáo V4](MASTER_V4_FINAL_REPORT.md).

## 3. Thay đổi V5

No product source changes required.

Đã thêm bằng chứng V5, bộ câu hỏi bảo vệ, phiếu thiết bị, hướng dẫn đọc và sidecar. Giữ byte gốc của hồ sơ lịch sử, cấu hình sản phẩm, dependency và test suite.

## 4. Đối chiếu fingerprint

Manifest hai thời điểm ngày 27/11/2026 UTC cho thấy lúc 14:58:37 lượt process cũ kết thúc trên 303100242e95bd74783e50c2c1e833eb9c0d9673fd10240ceb63387befa8fee7. Từ lượt release 18:57:58, composite là aa77c1d72853f84d9fd6593bfdbfc41b2dcb00fa0a05f5aa4b1116c828aa4d3b. Đây là mốc quan sát, không có commit để xác định giây chỉnh sửa. Ba file khác là useTransaction.ts (lưu block trước gửi để nhận replacement), browser-test.ts (kiểm cancel/reprice và các thay đổi phiên ví), benchmark.ts (đo giao dịch gas trước workload dài). Mã shutdown API không đổi. Trong V5 mỗi lệnh kiểm byte của composite trước và sau. [Mốc và hash hai phía](evidence/master-v5/reconciliation.json).

| Phạm vi | SHA-256 | Số tệp |
|---|---|---|
| runtime | 966ad3e7d166fc6b96cf092daade87c5cd3dcad9414eb8922408dad04260f39a | 37 |
| dependency | 0644c9ea2ae455aee26487bfdc582e008cadbbfe9bbaa1a0f231c96a241426fb | 7 |
| testHarness | 1adc365ad6adaaa3e3f9a12746d1f90ce71264613d6778d194cf0687380657bd | 23 |
| buildAndOther | 5bcc3902fad743d27efff0082d464bff21004ad41002b594f2acbcff941455f7 | 32 |

Danh sách thành viên của từng nhóm nằm ở candidate.json. BuildAndOther bao gồm cấu hình build và các đầu vào khác còn lại. Sidecar có hash riêng của các config build và tài liệu. Manifest trong mỗi ZIP mô tả payload riêng, còn SHA ngoài ZIP gồm cả cấu trúc nén.

## 5. Process acceptance

Harness V4 nguyên byte có SHA-256 f400ba0cd069a342430e2681330fcdc9109edc1baf66c27f7428be13fdb5f162. Node child và mongod thật chạy trong deployment riêng. IPC trên Windows dispatch SIGTERM/SIGINT vào listener. Timeout chủ động đóng kết nối. Trạng thái request 0 trong harness nghĩa là fetch không nhận HTTP response. Thời lượng sau đây gồm cả lần restart.

| Lượt | Tổng s | Drain rồi restart ms | Deadline rồi restart ms | Exit khi Mongo offline |
|---|---:|---:|---:|---:|
| process1 | 27.844 | 1805 | 2717 | 1 |
| process2 | 20.453 | 1785 | 3122 | 0 |
| process3 | 23.031 | 2157 | 3184 | 0 |
| process-observer | 140.593 | 1654 | 2711 | 1 |

Mỗi lượt xác minh đường drain trả HTTP 200/exit 0, deadline rơi kết nối/exit 1, readiness 503 khi Mongo dừng, rồi restart giữ nguyên tập tuple transactionHash, logIndex, type. Lượt observer có harness riêng, so bốn snapshot gồm cursor, scope, blockHash, 17 tuple duy nhất và metadata 3 sự kiện. NODE_OPTIONS đặt unhandled-rejections=strict. API suite kiểm chặn sync mới trong lúc dừng. Exit code phản ánh toàn bộ cleanup; số lần gọi riêng từng driver và tín hiệu kernel POSIX chưa đo trực tiếp. [Assertion, UTC và log từng lượt](evidence/master-v5/process-results.json).

## 6. Dependency security

Full audit exit 1 với 0 Critical, 8 High, 3 Moderate, 1 Low. Bỏ dev dependency cho 0 phát hiện. Tám High là tác động trực tiếp hoặc lan theo đồ thị Hardhat/Zod. GHSA-mrhx-c7xc-m3w5 ảnh hưởng việc xác thực collection quá lớn; bản vá Zod 4.6.6 nằm ngoài range ^3.23.8 của Hardhat 3.23.0 và hardhat-ethers 4.2.3 truy vấn từ registry. Giới hạn input và cô lập công cụ build/test; tránh đưa đầu vào không tin cậy vào toolchain. Strict gate HOLD. Chủ dự án chưa chấp nhận residual risk.

Minimatch cần 11.0.1 cho khoảng bị ảnh hưởng (pattern tốn tài nguyên), glob 14.0.2 (hủy thao tác duyệt tệp), esbuild 0.28.1 (dev server Windows). Tệp audit liệt kê node thực sự dính, gồm esbuild lồng trong tsup, minimatch trong glob/mocha và zod lồng trong các plugin. Kiểm phạm vi dev server và không công khai dịch vụ phát triển. [Audit đầy đủ](evidence/master-v5/audit.json) · [Audit production](evidence/master-v5/audit-prod.json) · [Thông tin chính thức từng advisory](evidence/master-v5/upstream.json).

## 7. Automated functional acceptance

Contract 32/32, API 40/40, frontend 6/6, browser dev 34/34, browser built 34/34, preflight 2/2, release 7/7. Tổng 155/155. Các lượt npm test, integration và archive rebuild có ca trùng nên đếm mỗi suite/mode một lần. So manifest test với V4 xác nhận assertions, skip, retry và timeout giữ nguyên. Checkout V5 hoàn thành install, compile, typecheck, ESLint, build, demo:check, demo và restart. Full audit exit 1 là kết quả security riêng. [Kết quả suite](evidence/master-v5/suite-results.json) · [Lệnh, thời gian, exit code và SHA của raw log](evidence/master-v5/commands.json).

## 8. Hiệu năng

V5 đối chiếu tám raw JSON thuộc bốn cặp benchmark trước/sau V4, từng workload, hai vòng, warm-up, số mẫu, p50/p95/p99 (khi đủ mẫu), throughput, RPC, query, CPU và RSS. Mỗi phía 4.174 mẫu, 0 lỗi. V4: 100 event/search/concurrency 5 giảm từ 100 xuống 5 query/request nhưng p95 tăng 907 lên 939 ms. 1.000 event/wallet/concurrency 10 p95 tăng 299 lên 342 ms. Số request đồng thời cao nhất trong ma trận là 100. Không có phép đo tải mới trong V5. [Đối chiếu toàn bộ](evidence/master-v5/benchmark-validation.json).

## 9. Thiết bị và người dùng

Phạm vi gồm 21 ca MetaMask, 12 ca camera, 5 ca hai người/hai thiết bị, 5 ca điện thoại và 5 ca gián đoạn mạng. Người dùng báo có đủ hai laptop. Chuẩn bị fixture riêng với hai địa chỉ staff và năm vé. Việc seed, cấp quyền và chạy harness không ký thay người dùng. Thời điểm lập tài liệu chưa nhận đủ bằng chứng V5 từ từng người. 19 ca kỹ thuật lịch sử có chỉ mục riêng. [Checklist và mẫu biên bản](MANUAL_V5.md).

## 10. Triển khai

Hardhat Local 31337 đã thử trên node cô lập. Sepolia và public HTTPS giữ NOT TESTED, cần quyền triển khai, ví test và hạ tầng phù hợp. Thử nghiệm hai laptop LAN dùng cổng local và ví test riêng. [Hướng dẫn triển khai](DEPLOYMENT.md).

## 11. Tính toàn vẹn

Đã đối chiếu 32 command ledger V4, 149 dòng lệnh với file log và manifest tương ứng, ảnh manual, receipt final, chỉ mục optimization và 10 nguồn UML với 20 bản render. Mỗi log mới có UTC, cwd, exit code, duration và hash. External verification kiểm lại các đường dẫn sau khi giải nén; scanner dùng mẫu bí mật, checksum BIP39 tiếng Anh và OCR PNG. [Báo cáo lịch sử](evidence/master-v5/historical-integrity.json).

## 12. Tương thích

So sánh trực tiếp Solidity, ABI canonical, creation bytecode và runtime bytecode biên dịch mới với hash V4. Shared typed data, Mongo model và deployment gốc cùng hash. Source contract và bytecode trùng cho cùng layout; kiểm bằng tính đồng nhất thay vì chạy migration. API, web, test và package-lock trùng byte. [Digest chi tiết](evidence/master-v5/compatibility.json).

## 13. Kiểm chứng phát hành

DEMO phục vụ trình diễn. SOURCE gồm code/test/tài liệu. EVIDENCE chứa log và hồ sơ lịch sử. REVIEW hợp nhất SOURCE và EVIDENCE. DEFENSE chứa bộ đọc bảo vệ. Xem NFTicket-verification-V5.json và NFTicket-FINAL-HANDOFF-REPORT-V5.md nằm cạnh ZIP để biết CRC, hash, size, path, secret scan, log cài đặt/build/E2E và kết quả khởi động từ ZIP thực tế. SHA của gói tổng nằm ở file .sha256 ngoài gói. Script gốc npm run submission là công cụ V4. Công cụ kiểm chứng V5 lưu trong evidence/tools của vòng V5.

## 14. Giới hạn còn lại

Một writer indexer; rebuild nếu reorg sâu; search O(N); QR còn hạn có thể bị xuất trình trước; metadata off-chain; chưa hỗ trợ refund; thiếu bằng chứng quy mô production. [Giải thích giới hạn](defense/LIMITATIONS.md).

## 15. Tệp thay đổi

[Danh sách created/modified/deleted/moved](evidence/master-v5/changes.json) đối chiếu theo đường dẫn công khai V4. Các sidecar, clean checkout và relay thiết bị nằm ngoài payload sản phẩm. Không sửa hồ sơ nghiệm thu lịch sử.

## 16. Bảo vệ đồ án

Bắt đầu từ [tổng quan](defense/DEFENSE_OVERVIEW.md), [kịch bản 5/10/15 phút](defense/DEMO_SCRIPT.md), [47 câu phản biện](defense/TECHNICAL_QA.md), [sơ đồ đọc mã](defense/QUICK_REFERENCE.md) và [xử lý sự cố](defense/TROUBLESHOOTING.md).

## 17. Freeze

RELEASE_FREEZE.json ngoài ZIP ghi giờ UTC khi kiểm xong, fingerprint và quyết định tương ứng với chính byte đã nén. Khi thiếu sidecar, chỉ có thể xác nhận trạng thái candidate. Sau freeze, mọi thay đổi cần một phiên bản mới và kiểm lại gate ảnh hưởng.

## 18. Quyết định

A PASS và B PASS LOCAL ở checkout. C HOLD theo audit full. E NOT TESTED với phạm vi chưa có phiếu thực hiện đủ. D và F được quyết định bởi sidecar sau cài/build từ ZIP. Có thể trình diễn local khi B/D đạt. Nộp đồ án có điều kiện cần chủ dự án quyết định với hiểu biết về security và phần nghiệm thu còn mở. Nghiệm thu nghiêm ngặt vẫn HOLD.
