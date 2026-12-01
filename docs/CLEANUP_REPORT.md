# Dọn dẹp V2 — thay đổi có thể kiểm chứng

Không có Git repository nên không thể mô tả uncommitted diff theo Git. Snapshot trước sửa `D:\NFTicket-Optimization-Backups\20261114-234712` có 645 tệp công khai và manifest SHA-256; không đọc/copy thông tin ví. Backup nằm ngoài cây đóng gói. [Inventory AST/CLI](evidence/optimization/20261114-234712/code-inventory.json) phân tích65 source, 335 static/dynamic/re-export imports (không có computed import), đối chiếu package CLI, route lazy imports, ABI/event/CLI deploy và test. Không kết luận endpoint/component dead chỉ vì UI không gọi trực tiếp.

Trên 645 file công khai gốc: **602 giữ nguyên, 35 sửa, 8 chuyển lịch sử có hash, 0 xóa vĩnh viễn**. Bốn entrypoint được hợp nhất bằng wrapper; số này là tập con của file sửa, không cộng hai lần. Thêm 5 file code/công cụ/test; tài liệu/minh chứng mới thống kê riêng ở manifest cuối. Không bỏ business module/test/ABI nào. [Danh sách từng path](evidence/optimization/20261114-234712/comparison.json).

| File | Xử lý | Lý do / chứng minh |
| --- | --- | --- |
| `scripts/finalize-reports.mjs` | Chuyển bản gốc vào `docs/history/pre-v2/scripts/finalize-reports.mjs.txt` | Generator audit theo phiên cũ; không còn import/CLI vận hành; SHA đã đối chiếu, giữ bản sao ngoài workspace |
| `scripts/update-audit-report.mjs` | Chuyển bản gốc vào `docs/history/pre-v2/scripts/update-audit-report.mjs.txt` | Generator audit theo phiên cũ; không còn import/CLI vận hành; SHA đã đối chiếu, giữ bản sao ngoài workspace |
| `scripts/update-master-docs.mjs` | Chuyển bản gốc vào `docs/history/pre-v2/scripts/update-master-docs.mjs.txt` | Generator audit theo phiên cũ; không còn import/CLI vận hành; SHA đã đối chiếu, giữ bản sao ngoài workspace |
| `scripts/render-check-evidence.mjs` | Chuyển bản gốc vào `docs/history/pre-v2/scripts/render-check-evidence.mjs.txt` | Generator audit theo phiên cũ; không còn import/CLI vận hành; SHA đã đối chiếu, giữ bản sao ngoài workspace |
| `scripts/inventory.mjs` | Chuyển bản gốc vào `docs/history/pre-v2/scripts/inventory.mjs.txt` | Generator audit theo phiên cũ; không còn import/CLI vận hành; SHA đã đối chiếu, giữ bản sao ngoài workspace |
| `scripts/check-data-integrity.ps1` | Chuyển bản gốc vào `docs/history/pre-v2/scripts/check-data-integrity.ps1.txt` | Generator audit theo phiên cũ; không còn import/CLI vận hành; SHA đã đối chiếu, giữ bản sao ngoài workspace |
| `scripts/submission-files.ps1` | Chuyển bản gốc vào `docs/history/pre-v2/scripts/submission-files.ps1.txt` | Generator audit theo phiên cũ; không còn import/CLI vận hành; SHA đã đối chiếu, giữ bản sao ngoài workspace |
| `scripts/finalize-acceptance-package.py` | Chuyển bản gốc vào `docs/history/pre-v2/scripts/finalize-acceptance-package.py.txt` | Generator audit theo phiên cũ; không còn import/CLI vận hành; SHA đã đối chiếu, giữ bản sao ngoài workspace |
| `scripts/package-submission.ps1` | Hợp nhất logic vào release.py/checks.mjs; giữ wrapper | Giữ entrypoint cũ, ngăn hai pipeline khác nhau; nguyên bản ở history |
| `scripts/verify-submission.ps1` | Hợp nhất logic vào release.py/checks.mjs; giữ wrapper | Giữ entrypoint cũ, ngăn hai pipeline khác nhau; nguyên bản ở history |
| `scripts/verify-current-archive.ps1` | Hợp nhất logic vào release.py/checks.mjs; giữ wrapper | Giữ entrypoint cũ, ngăn hai pipeline khác nhau; nguyên bản ở history |
| `scripts/record-checks.mjs` | Hợp nhất logic vào release.py/checks.mjs; giữ wrapper | Giữ entrypoint cũ, ngăn hai pipeline khác nhau; nguyên bản ở history |
| `scripts/benchmark.ts` | Thêm công cụ/test vận hành | Runner/benchmark/paired release và kiểm tra an toàn, không thêm nghiệp vụ |
| `scripts/checks.mjs` | Thêm công cụ/test vận hành | Runner/benchmark/paired release và kiểm tra an toàn, không thêm nghiệp vụ |
| `scripts/release.py` | Thêm công cụ/test vận hành | Runner/benchmark/paired release và kiểm tra an toàn, không thêm nghiệp vụ |
| `scripts/release_security.py` | Thêm công cụ/test vận hành | Runner/benchmark/paired release và kiểm tra an toàn, không thêm nghiệp vụ |
| `scripts/release_test.py` | Thêm công cụ/test vận hành | Runner/benchmark/paired release và kiểm tra an toàn, không thêm nghiệp vụ |
| `apps/api/src/controllers/events.ts` | Sửa có kiểm soát | API page/request cache hoặc explicit plugin/test hồi quy; xem diff và regression |
| `apps/api/src/controllers/tickets.ts` | Sửa có kiểm soát | API page/request cache hoặc explicit plugin/test hồi quy; xem diff và regression |
| `apps/api/src/services/events.ts` | Sửa có kiểm soát | API page/request cache hoặc explicit plugin/test hồi quy; xem diff và regression |
| `apps/api/test/api.test.ts` | Sửa có kiểm soát | API page/request cache hoặc explicit plugin/test hồi quy; xem diff và regression |
| `apps/api/test/event-list-performance.test.ts` | Sửa có kiểm soát | API page/request cache hoặc explicit plugin/test hồi quy; xem diff và regression |
| `packages/contracts/hardhat.config.ts` | Sửa có kiểm soát | API page/request cache hoặc explicit plugin/test hồi quy; xem diff và regression |
| `packages/contracts/package.json` | Sửa có kiểm soát | API page/request cache hoặc explicit plugin/test hồi quy; xem diff và regression |
| `scripts/browser-test.ts` | Sửa đầu ra/cấu hình | Phiên evidence riêng, alias chuẩn, dependency graph đã kiểm chứng |
| `scripts/measure-web.ts` | Sửa đầu ra/cấu hình | Phiên evidence riêng, alias chuẩn, dependency graph đã kiểm chứng |
| `package.json` | Sửa đầu ra/cấu hình | Phiên evidence riêng, alias chuẩn, dependency graph đã kiểm chứng |
| `package-lock.json` | Sửa đầu ra/cấu hình | Phiên evidence riêng, alias chuẩn, dependency graph đã kiểm chứng |

Các file source/config còn lại giữ nguyên nếu không nằm modifiedPaths. Tất cả docs .md gốc + README/TASKS đã có snapshot nguyên byte trước khi sửa; 15 tài liệu chuẩn là điểm đọc hiện tại, sáu báo cáo cũ thành pointer ngắn. UML src/SVG/PNG và render-result giữ nguyên; API tối ưu nội bộ không đổi actor/sequence. .agents giữ workspace, chuyển vào EVIDENCE khi đóng gói vì không cần runtime/build.

## Dependency

Gỡ direct `@nomicfoundation/hardhat-toolbox-mocha-ethers`; thay bằng năm plugin đã có/đang dùng ở đúng version cũ: hardhat-ethers, hardhat-ethers-chai-matchers, hardhat-mocha, hardhat-network-helpers, hardhat-typechain. Typechain giữ vì tests dùng type sinh; network-helpers dùng fixture/time. Bỏ transitive Ignition/Verify/Keystore và phần phụ chỉ do toolbox kéo vào. Không runtime dependency nào bị bỏ, không nâng major, không audit fix --force.

[Lock diff](evidence/optimization/20261114-234712/dependency-diff.json):687 → 650 entries,37 bỏ,0 thêm,0 đổi resolved version. Nguyên lock trước sửa ở backup. Clean npm ci/compile/typecheck/lint/123 tests/build kiểm chứng graph mới.

Giữ local.ts/integration.ts/seed/grant/mongo/sync-abi/deploy (CLI/test thực sự dùng), render-uml/setup-audit-tools (tái tạo UML) và verify-acceptance-receipts (đọc receipt lịch sử). Console CLI/progress và error vận hành được giữ; không thấy console debug frontend cần gỡ. Không tạo abstraction hoặc xóa nhánh chức năng chỉ để giảm số dòng.

Không xóa node_modules, cache, build, MongoDB hoặc browser profile ở workspace gốc; chúng chỉ bị loại khỏi ZIP. Do lưu lịch sử và thêm ảnh/log, tổng thư mục công khai có thể tăng. Dung lượng logic code/config và bundle được đo riêng ở [so sánh](OPTIMIZATION_COMPARISON.md); không biến việc loại khỏi gói thành số dung lượng đĩa đã giải phóng.
