# Phạm vi kiểm thử hiện hành

Kết quả thực thi và lệnh/thời gian/exit code ở [FINAL_TEST_REPORT](FINAL_TEST_REPORT.md). Số tham khảo 116 trong yêu cầu không phải số cố định. V2 bổ sung test phân trang/cache và an toàn ZIP, không xóa test cũ để tạo PASS.

| Nhóm | File / phạm vi |
| --- | --- |
| Contract | packages/contracts/test/EventTicketNFT.ts: 32 test ERC-721/interfaces, quyền, payment/supply/time, mint atomic, nonce/domain/expiry, replay, transfer, race, reentrancy, withdraw |
| API | apps/api/test/api.test.ts: 32 integration thật; auth/nonce/session/origin/role, draft/publish, buy/owner/revenue, sync/reorg/replay, RPC timeout/Mongo outage/recovery, phân trang/fallback metadata/filter, nhiều event, transfer, used flag và metadata thiếu |
| API scheduling | apps/api/test/event-list-performance.test.ts: 3 test shared clock, đúng ID range/empty page, request-local event reuse và không giữ owner cũ qua request |
| Frontend unit | apps/web/test: 6 test validation và xử lý lỗi camera; các test lỗi thiết bị không chứng minh quét camera vật lý |
| Browser dev / production | scripts/browser-test.ts: 28 ca mỗi mode, full tạo/mua/mint/QR/check-in/replay/thống kê/withdraw, pending/reject/retry, refresh NFT không nháy rỗng, dialog/keyboard/filter, 7 route ở 390/768px và desktop |
| Preflight unit | scripts/demo-preflight.test.mjs: 2 test đúng/sai readiness, không đổi chain/DB |
| Release unit | scripts/release_test.py: 6 test thứ tự kết quả release, path traversal/private runtime, ZIP slip, manifest sai, cấu hình package DEMO và liên kết gói bị thiếu |

API/browser dùng Hardhat EVM và mongod thật riêng. Bridge EIP-1193 trong Browser E2E ký và gửi giao dịch thật nhưng không kiểm chứng popup MetaMask Extension. Golden flow dựa receipt/log/ownerOf, không chỉ toast UI. Không có fake business API hoặc receipt.

[Báo cáo 24/11](FINAL_RESTORATION_TEST_REPORT.md) ghi từng lệnh, thời lượng, exit code và log cho phiên khôi phục 24/11. Báo cáo đó bao gồm 5 ca API hồi quy bổ sung cho trang đầu/danh sách rỗng, query phân trang lỗi, phân trang chain ổn định, lọc metadata/trạng thái, và quyền sở hữu/metadata NFT trên nhiều event, transfer, used flag và outage MongoDB. 19 ca thiết bị lịch sử được giữ nguyên với đúng phiên. Kiểm thử MetaMask thủ công mới, hai người thao tác độc lập, Sepolia, tải lớn và kiểm toán độc lập chưa được chạy trong phiên khôi phục.
