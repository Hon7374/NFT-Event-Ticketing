# Audit tối ưu cuối V2 — đã xử lý phần kỹ thuật có bằng chứng

Phiên 20261114-234712; backup ngoài workspace `D:\NFTicket-Optimization-Backups\20261114-234712`,645 file công khai/24.190.952 byte; manifest SHA b9736344bd7a10b020e86ff4f8c14102b7eba5152ba7f766f1cd817b828cf9d9. Workspace không có Git; không đọc secret, reset chain/DB, đổi Solidity/ABI/EIP-712/schema hoặc profile cá nhân. Không phát hiện P0/P1 sản phẩm mở trong phạm vi review/test; không phải security audit độc lập.

| Mức / nguyên nhân, đường dẫn | Xử lý / rủi ro khi sửa | Bằng chứng / trạng thái |
| --- | --- | --- |
| P1 vận hành: record-checks/measure-web/browser-test ghi đè evidence tên cố định | Runner phiên riêng, output qua NFTICKET_EVIDENCE_DIR; rủi ro link cũ nên giữ byte gốc | Đã sửa;284 evidence cũ đúng hash, index/link/manifest được kiểm tra khi pack |
| P1 vận hành: nhiều packager FINAL, script gắn lịch sử có thể tạo hồ sơ không đồng bộ | release.py paired OPTIMIZED + wrappers; bản cũ lưu history; rủi ro thiếu file build nên npm ci/build từ extraction | Đã sửa;3 release safety tests PASS, final verification ngoài ZIP là bằng chứng gói cụ thể |
| P2: controllers/events.ts/services/events.ts đọc tất cả trước phân trang | Unfiltered page theo dảiID chain; filtered giữ fallback. Rủi ro total/thứ tự/quyền/sót filter | Đã sửa; integration deepEqual/filter/page/empty, RPC47→16 |
| P2: controllers/tickets.ts/services/events.ts lặp view metadata từng NFT | Gom eventId trong request; không cache owner/nonce xuyên request. Rủi ro stale ownership | Đã sửa; transfer/replay integration và scheduling, metadata12→1 |
| P2: hardhat config/package toolbox dư Ignition/Verify/Keystore | Giữ5 plugin thực dùng cùng version, bỏ 37 lock entries. Rủi ro mất build/type fixtures | Đã sửa; clean npm ci/compile/typecheck/123 regression/build PASS |
| P2 hồ sơ: số test/hash và CURRENT_ACCEPTANCE nhiều phiên bị hiểu là mới |15 tài liệu chính, pointer lịch sử, index hash; snapshot 34 file nguyên byte | Đã sửa; trạng thái current vs historical rõ, hash ZIP bên ngoài |
| P2 dev toolchain: npm audit còn 18 entries, trong đó8high | Giảm23→18 nhờ bỏ graph không dùng. Giữ version tương thích, không force Zod3→4/downgrade plugin | Còn giới hạn có công bố; omit-dev0, không endpoint ứng dụng dùng parser dev này |
| P2 thiết kế: QR copy trong TTL, metadata tập trung, indexer một writer | Giữ protocol và công bố rủi ro; không tăng kiến trúc ngoài học phần | Chấp nhận giới hạn MVP; race/replay/reorg/Mongo outage được test; two-human NOT TESTED |

## Reachability advisory dev

App dùng Zod4.6.7; Zod3.25.76 trong Hardhat/tool plugins xử lý cấu hình dự án tin cậy, không phải payload API. [Advisory Zod](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) mô tả exhausted memory với collection quá lớn. Các entry high của Hardhat/plugin kế thừa graph này; không được diễn giải thành0 high toàn cây. Không có fix Zod3 tương thích được npm đề xuất.

Glob/minimatch dùng pattern file test/build cố định trong repo, không lấy glob từ HTTP. [Minimatch](https://github.com/advisories/GHSA-g3hv-75wg-m249), [glob cancellation](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4). Esbuild dùng build pipeline, không dùng esbuild serve cho nội dung không tin cậy; [Windows serve advisory](https://github.com/advisories/GHSA-g7r4-m6w7-qqqr). Đánh giá exposure này là suy luận từ imports/CLI và đường request, không khẳng định công cụ không thể bị khai thác trong mọi môi trường.

Không nâng major hàng loạt để biến audit thành0; tránh phá Hardhat3/Mocha12/TS hiện đã kiểm chứng. Chỉ build/test repo tin cậy, không công khai dev server; trước triển khai public cần đánh giá lại dependency fixes. Log audit sau exit1 vì18 advisory, runtime audit exit0 vì0, cả hai được giữ nguyên trong evidence.

## Bảo mật và vận hành được đối chiếu

Validation Zod strict/24KB, Helmet/CORS/Origin/rate limit; nonce32 byte một lần/TTL 5 phút gắn deployment, cookie HttpOnly SameSiteStrict TTL 2 giờ với token hash DB; role đọc chain hiện tại. API không giữ khóa/ký tx thay ví. Indexer unique(scope,tx,log), lock trong tiến trình, confirmations/cursor/reorg rebuild và retry tick; RPC timeout/Mongo reconnect hữu hạn đã test. Không đổi schema hoặc thêm cache làm cũ quyền/giá.

ERC-721/AccessControl, exact ETH/mint atomic, reentrancy/CEI, owner hiện tại + domain/nonce/deadline + staff/admission, used NFT không transfer;32 contract tests. QR90 giây/max120 giây giảm cửa sổ replay nhưng bản sao vẫn có thể dùng trước; không chống sao chép tuyệt đối. MetadataURI tập trung và tính sẵn sàng endpoint còn là giới hạn.

Chrome cá nhân: không có connector browser cá nhân khả dụng, Companion page_id null ở kiểm tra phiên; 403 là lịch sử, không tái hiện lại. Không vượt bảo vệ profile hoặc đọc credentials. Camera/MetaMask19 ca trước giữ nguyên, read-only17receipt/11owner xác minh mới; không chạy lại19 ca V2. [Human signoff](HUMAN_SIGNOFF.md) NOT TESTED.
