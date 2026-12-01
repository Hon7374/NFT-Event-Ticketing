# Kiểm thử tối ưu V2 — kết quả thực tế

Phiên 20261114-234712, ngày local 15/11/2026. npm ci mới ở thư mục độc lập `D:\NFTicket-Optimization-Checks\20261114-234712\source`; Mongo/EVM cho API/browser là instance thật do test sở hữu. Không reset MongoDB/Hardhat gốc. [Ledger lệnh](evidence/optimization/20261114-234712/checks-2026-11-14T17-29-30-272Z.json) chứa Node/cwd/UTC/exit/count/hash stdout.

**123/123 lượt regression PASS**, 0 fail/skip: 32 contract + 26 API (23 integration + 3 scheduling) + 6 frontend + 27 browser dev + 27 production + 2 preflight unit + 3 release safety. Compile/typecheck/ESLint/build đều exit0. Đây là lượt theo mode, không tuyên bố 123 kịch bản người dùng độc lập. Preflight live có 4 kiểm tra readiness và không cộng thêm vào tổng unit/E2E.

| Lệnh | Bắt đầu → kết thúc (UTC) | Exit | PASS / số test | Log |
| --- | --- | ---: | --- | --- |
| `npm ci --no-audit --no-fund` | 2026-11-14T17:03:27.863321+00:00 → 2026-11-14T17:04:14.826533+00:00 | 0 | PASS | [stdout](evidence/optimization/20261114-234712/npm-ci-clean.txt) |
| `npm run compile` | 2026-11-14T17:29:30.274Z → 2026-11-14T17:29:31.933Z | 0 | PASS | [stdout](evidence/optimization/20261114-234712/compile-2026-11-14T17-29-30-272Z.txt) |
| `npm run typecheck` | 2026-11-14T17:29:31.936Z → 2026-11-14T17:29:42.110Z | 0 | PASS | [stdout](evidence/optimization/20261114-234712/typecheck-2026-11-14T17-29-30-272Z.txt) |
| `npm run lint` | 2026-11-14T17:29:42.110Z → 2026-11-14T17:29:44.547Z | 0 | PASS | [stdout](evidence/optimization/20261114-234712/lint-2026-11-14T17-29-30-272Z.txt) |
| `npm run test -w @nfticket/contracts` | 2026-11-14T17:29:44.548Z → 2026-11-14T17:29:46.292Z | 0 | 32 | [stdout](evidence/optimization/20261114-234712/contract-2026-11-14T17-29-30-272Z.txt) |
| `npm run test -w @nfticket/api` | 2026-11-14T17:29:46.294Z → 2026-11-14T17:30:02.284Z | 0 | 26 | [stdout](evidence/optimization/20261114-234712/api-2026-11-14T17-29-30-272Z.txt) |
| `npm run test:unit -w @nfticket/web` | 2026-11-14T17:30:02.285Z → 2026-11-14T17:30:03.211Z | 0 | 6 | [stdout](evidence/optimization/20261114-234712/frontend-2026-11-14T17-29-30-272Z.txt) |
| `npm run demo:check:test` | 2026-11-14T17:30:03.212Z → 2026-11-14T17:30:03.574Z | 0 | 2 | [stdout](evidence/optimization/20261114-234712/preflight-unit-2026-11-14T17-29-30-272Z.txt) |
| `npm run test:release` | 2026-11-14T17:30:03.575Z → 2026-11-14T17:30:04.160Z | 0 | 3 | [stdout](evidence/optimization/20261114-234712/release-unit-2026-11-14T17-29-30-272Z.txt) |
| `npm run build` | 2026-11-14T17:30:04.162Z → 2026-11-14T17:30:09.744Z | 0 | PASS | [stdout](evidence/optimization/20261114-234712/build-2026-11-14T17-29-30-272Z.txt) |
| `npm run test:browser` | 2026-11-14T17:30:09.745Z → 2026-11-14T17:30:59.256Z | 0 | 27 | [stdout](evidence/optimization/20261114-234712/browser-dev-2026-11-14T17-29-30-272Z.txt) |
| `npm run test:browser -- --built --evidence --performance=after` | 2026-11-14T17:30:59.256Z → 2026-11-14T17:32:02.272Z | 0 | 27 | [stdout](evidence/optimization/20261114-234712/browser-production-2026-11-14T17-29-30-272Z.txt) |
| `npm run demo:check` | 2026-11-14T17:32:02.273Z → 2026-11-14T17:32:03.220Z | 0 | PASS | [stdout](evidence/optimization/20261114-234712/demo-preflight-2026-11-14T17-29-30-272Z.txt) |
| `npm run demo` | 2026-11-14T17:34:46.417Z → 2026-11-14T17:34:46.853Z | 0 | PASS | [stdout](evidence/optimization/20261114-234712/demo-final-1794677686416.txt) |

Browser production có 17 screenshot mới, QR/textarea được mask; tất cả là EIP-1193 bridge với transaction thật, không phải popup MetaMask/camera thật. Vé của tôi được giữ khi poll 15 giây bị delay; đổi ví xóa dữ liệu ví trước. Nhấn QR liên tiếp chỉ một signing request; reject giải phóng khóa và retry. Mua/mint/check-in/replay/withdraw đối chiếu chain, không chỉ toast.

[Revalidation receipt](evidence/optimization/20261114-234712/receipt-revalidation.json): 17 tx cũ và 11 owner NFT khớp chain đang chạy; race status1/status0, cùng block/proof, đúng một TicketCheckedIn. Đây là đọc lại receipt lịch sử, không phải 19 ca thiết bị chạy mới. [Preservation](evidence/optimization/20261114-234712/preservation.json): 284 evidence cũ không đổi, 34 snapshot lịch sử đúng hash, 60 tham chiếu ảnh/receipt có thật.

Audit toàn cây exit1 vì advisory: trước 23 (13high/9moderate/1low), sau 18 (8 high/9 moderate/1 low), runtime omit-dev exit0 với 0. Không gán npm audit exit1 thành test PASS. Xem [phân tích](FINAL_OPTIMIZATION_AUDIT.md).

Kết quả npm ci/build/tests **từ chính ZIP xuất bản** được ghi sau đóng gói trong OPTIMIZED.verification.json bên ngoài ZIP, với lệnh/UTC/exit/stdout hash và thư mục giải nén mới. Kết quả trên là clean source staging, không thay nhãn thành kiểm thử từ ZIP.

Giới hạn: không chạy lại camera vật lý/14 MetaMask toàn bộ trong V2; Chrome cá nhân, hai người thao tác độc lập, Sepolia và tải lớn NOT TESTED. [19 ca cũ](MANUAL_ACCEPTANCE.md) có phạm vi lịch sử riêng. Không phát hiện hồi quy trong phạm vi đã chạy; không phải chứng nhận kiểm toán độc lập.


## Vòng ứng viên từ ZIP

[Verification ứng viên](evidence/optimization/20261114-234712/candidate-zip-verification.json) ghi npm ci/build/typecheck và 40 lượt test (32 contract, 6 frontend, 2 preflight) từ thư mục giải nén mới, tất cả exit 0. Không cộng lượt chạy lặp này vào 123 regression chính. Sau cập nhật hồ sơ/TASKS, bản cuối được đóng gói lại và kiểm chứng riêng; hash/lệnh/UTC/exit code của chính bản cuối đọc ở sidecar.
