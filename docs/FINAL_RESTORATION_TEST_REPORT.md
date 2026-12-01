# Báo cáo khôi phục và xác minh NFTicket

**Phiên:** 20261124T005142Z · **Thời điểm log:** 24/11/2026 UTC · **Kết quả kiểm thử workspace:** PASS.

## Bản sao và phạm vi

Workspace không có Git repository. Trước khi sửa, đã lưu snapshot và SHA-256 của 762 tệp công khai tại `D:\NFTicket-Restoration-Checks\20261124T005142Z\baseline`; danh sách có trong `docs/evidence/restoration/20261124T005142Z/baseline-sha256.json`. Không reset MongoDB hoặc blockchain gốc. Các test dùng checkout, MongoDB và Hardhat EVM riêng.

Năm hồi quy API bổ sung bao phủ phân trang, tham số không hợp lệ, thứ tự ID và giá on-chain, tìm kiếm metadata/fallback, quyền sở hữu NFT qua nhiều sự kiện, chuyển NFT, trạng thái đã dùng và nonce. Smart Contract, ERC-721, ABI, EIP-712 và luật QR không đổi. Bốn sơ đồ UML được đối chiếu mã và render lại; đủ 10 PUML, 10 SVG, 10 PNG.

## Lần chạy cuối

Các lệnh dưới đây chạy trên checkout độc lập `D:\NFTicket-Restoration-Checks\20261124T005142Z\checkout-final`, ngoại trừ lần xác minh `test:release` cuối cùng chạy trong workspace. Thời gian là UTC; mỗi log cùng SHA-256 nằm trong [commands.json](evidence/restoration/20261124T005142Z/workspace-final/commands.json).

| Lệnh / hạng mục | Bắt đầu UTC | Exit code | Kết quả |
| --- | --- | ---: | --- |
| `npm ci --prefer-offline --no-audit --no-fund --cache D:\NFT-Event-Ticketing\.cache\npm` | 01:39:20 | 0 | PASS, 89.17 giây |
| `npm run compile` | 01:46:13 | 0 | PASS |
| `npm run typecheck` | 01:46:15 | 0 | PASS |
| `npm run lint` | 01:46:25 | 0 | PASS |
| `npm ls --depth=0 --workspaces --include-workspace-root` | 01:46:26 | 0 | PASS |
| Hardhat 3 và plugin resolution | 01:46:27 | 0 | PASS |
| Contract tests | 01:46:28 | 0 | PASS, 32/32 |
| API tests | 01:46:30 | 0 | PASS, 31/31 |
| Frontend unit tests | 01:46:48 | 0 | PASS, 6/6 |
| `npm run demo:check:test` | 01:46:49 | 0 | PASS, 2/2 |
| `npm run test:release` | 01:54:23 | 0 | PASS, 5/5 |
| `npm run build` | 01:46:50 | 0 | PASS |
| `npm run test:browser` | 01:46:58 | 0 | PASS, 27/27 |
| `npm run test:browser -- --built --evidence` | 01:48:12 | 0 | PASS, 27/27 |
| `verify-demo.mjs` (deploy, `demo:check`, `demo`, seed và Chromium) | 01:49:21 | 0 | PASS |

**Tổng: 130/130 assertion** — contract 32, API 31, frontend 6, preflight 2, release 5 và hai lượt browser 27 + 27. Demo tạo contract trên Hardhat Local 31337 và MongoDB cô lập, chạy preflight READY, seed ba sự kiện; Chromium mở bản production và thấy đủ ba thẻ sự kiện. Ảnh và log E2E mới ở thư mục `workspace-final`.

Lần API đầu tiên lúc 01:41:32 exit 1 (30/31): sau bài kiểm tra chủ động làm MongoDB gián đoạn, một request kế tiếp nhận 503 trong thời gian dịch vụ phục hồi. Bài kiểm tra outage được chuyển xuống cuối suite để không làm nhiễu test độc lập; lần chạy đầy đủ sau đó đạt 31/31. Cả lần đầu lẫn lần chạy cuối vẫn được giữ trong ledger/log.

## Giới hạn nghiệm thu thủ công

Browser E2E chạy với EIP-1193 provider thử nghiệm; đó không phải MetaMask Extension. Lượt khôi phục này không mở popup ví và không xác minh camera vật lý. Mười chín bản ghi nghiệm thu cũ được giữ nguyên, không cộng lại vào 130 assertion mới. MetaMask thật, camera vật lý và signoff hai người: **NOT TESTED** trong lượt này. Xem [MANUAL_ACCEPTANCE.md](MANUAL_ACCEPTANCE.md).

## Đóng gói

Ba archive đã giải nén và xác minh độc lập: manifest/CRC/hash chính xác; không có mục thiếu, thừa hoặc trùng; scan văn bản và OCR 202 PNG không có phát hiện. Từ SOURCE đã giải nén, `npm ci`, `npm run build`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run demo:check:test`, `npm run test:release`, `npm run test:browser` và `npm run test:browser -- --built` đều exit 0. Từ DEMO giải nén, `npm ci`, build, typecheck và `verify-demo.mjs` (deploy, `demo:check`, `demo`, seed, Chromium) đều exit 0. Lượt xác minh ZIP cuối được ghi trong `NFTicket-verification.json`, gồm UTC bắt đầu/kết thúc, thời lượng, lệnh, exit code và hash log thực tế.

`dist-submission/restoration-latest.json` trỏ tới release cuối; `NFTicket-archives.json`, `NFTicket-verification.json`, `NFTicket-acceptance.json` và `NFTicket-FINAL-HANDOFF-REPORT.md` ghi hash, byte thực tế và kết quả. Hash ZIP nằm ngoài ZIP để không tạo vòng tự tham chiếu.
