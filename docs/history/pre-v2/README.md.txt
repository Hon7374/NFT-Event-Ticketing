# NFTicket — Blockchain Event Ticketing

Master audit **14/11/2026**: giữ nguyên contract/ABI/models/lockfile và dữ liệu MongoDB; giảm request tìm kiếm 11→1, native QR dialog và hỗ trợ bàn phím tốt hơn. Kết quả: 32 contract, 21 API, 6 unit frontend, 24 browser ở mỗi dev/production. Xem [audit](docs/PROJECT_AUDIT.md), [test cuối](docs/FINAL_TEST_REPORT.md), [hiệu năng](docs/PERFORMANCE_REPORT.md), [Modern Web Guidance](docs/MODERN_WEB_GUIDANCE.md), [final review](docs/FINAL_REVIEW.md), [đóng gói](docs/PACKAGING_REPORT.md), [minh chứng](docs/EVIDENCE_INDEX.md) và [manual còn mở](docs/MANUAL_ACCEPTANCE.md).

Ứng dụng quản lý vé sự kiện bằng NFT cho học phần **Lập trình Blockchain, Trường Đại học Điện lực (EPU)**. Giao diện tiếng Việt; vé ERC-721 được mua bằng ETH và check-in bằng chữ ký EIP-712. Blockchain local thực thi giao dịch thật, không giả lập kết quả bằng JavaScript.

## Chạy trên Windows / PowerShell

Yêu cầu Node.js **22.13+** (khuyến nghị Node 24), npm, MetaMask. Chạy các lệnh từ `D:\NFT-Event-Ticketing`.

```powershell
npm ci
Copy-Item .env.example .env
npm run compile
```

Mở các terminal riêng, giữ các dịch vụ hoạt động:

```powershell
# Terminal 1 — chọn MỘT cách chạy MongoDB:
docker compose up -d mongo
# Hoặc khi chưa chạy Docker Desktop:
npm run mongo
```

`npm run mongo` tải và chạy **mongod 8.0.17 thật**, lưu dữ liệu bền vững trong `.local/mongo`. Lần đầu cần Internet và khoảng 756 MB tải xuống trên Windows. Không chạy cách này đồng thời với MongoDB ở cổng 27017.

```powershell
# Terminal 2 — Blockchain local, giữ terminal mở
npm run chain
```

```powershell
# Terminal 3 — triển khai hợp đồng, sau đó chạy API
npm run deploy
npm run dev:api
```

```powershell
# Terminal 4 — sau khi API báo sẵn sàng
npm run seed
npm run dev:web
```

Truy cập **http://localhost:5173**; API **http://localhost:4000/api/health**. Dùng hostname `localhost` cho trình duyệt để khớp `WEB_ORIGIN`. `npm run dev` có thể chạy API + web cùng lúc sau khi chain/Mongo/deploy đã sẵn sàng.

## MetaMask và buổi demo

Thêm mạng **Hardhat Local**, RPC `http://127.0.0.1:8545`, Chain ID **31337**, tiền tệ **ETH**. Import khóa của các tài khoản **local** được Hardhat in tại terminal:

| Hardhat account | Vai trò | Địa chỉ |
| --- | --- | --- |
| #0 | Admin / Organizer, được cấp quyền lúc deploy | `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266` |
| #1 | Buyer | `0x70997970C51812dc3A010C7d01b50e0d17dc79C8` |
| #2 | Check-in Staff, được seed cấp theo sự kiện | `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC` |

Các ví này có ETH thử nghiệm khi khởi động node. Chỉ dùng khóa được node local tạo cho mạng local, không nạp tài sản thật. Dự án không lưu private key trong source hoặc frontend.

1. Ví #0: `/admin` → xác thực bằng chữ ký → tạo sự kiện; đặt đóng bán trước bắt đầu, bắt đầu trong 1 giờ tới để check-in ngay.
2. Ví #1: chọn sự kiện đang mở → mua vé → xác nhận MetaMask → đợi receipt → `/my-tickets`.
3. Tạo QR và ký typed data; mã hết hạn sau **90 giây**.
4. Ví #0 cấp quyền #2 trong phần Quản lý sự kiện (ba sự kiện seed đã cấp).
5. Ví #2: `/checkin` → xác thực → chọn sự kiện → quét camera hoặc dán JSON → kiểm tra → xác nhận giao dịch.
6. Quét lại: bị từ chối. Ví #0 kiểm tra vé bán/doanh thu/check-in rồi rút doanh thu.

Kịch bản đầy đủ: [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md).

## Tính năng đã triển khai

- Admin cấp `ORGANIZER_ROLE`; mỗi organizer chỉ quản lý sự kiện do mình tạo.
- Tạo sự kiện on-chain; metadata có thể sửa qua API được xác thực. Giá, supply và lịch bán bất biến sau tạo.
- Tìm kiếm/lọc sự kiện; mua 1–10 vé/giao dịch, exact ETH, kiểm soát thời gian/supply.
- ERC-721 enumerable; trang vé đọc chủ sở hữu và trạng thái trực tiếp từ chain.
- QR EIP-712 90 giây ràng buộc chain/contract/token/event/nonce/deadline; contract tự kiểm tra chữ ký và quyền staff.
- Nonce tăng khi chuyển NFT, thu hồi QR hoặc check-in; vé đã dùng không chuyển nhượng được.
- Camera QR và nhập JSON; API kiểm tra trước, ví staff gửi giao dịch; chỉ receipt thành công mới báo check-in.
- Dashboard: vé bán/còn lại, doanh thu tích lũy/số dư có thể rút, log giao dịch và check-in đã xác nhận.
- Xác thực ví bằng nonce một lần, phiên cookie HttpOnly có thể logout; CORS cụ thể, validation và rate limit.
- Indexer có cursor, khóa trùng theo transaction/log, khôi phục projection khi reorg được phát hiện.
- Ba sự kiện demo được tạo bằng giao dịch thật; seed không tự mua vé hoặc đánh dấu check-in.

## Cấu trúc chính

```text
apps/web/                  React, Tailwind, MetaMask, QR và các trang tiếng Việt
apps/api/src/              Express: routes/controllers/services/models/middlewares
apps/api/test/             Test tích hợp với MongoDB và EVM riêng
packages/contracts/       Solidity, Hardhat 3, deploy và 32 test bảo mật
packages/shared/src/      DTO, Zod schema, EIP-712 types và ABI sinh tự động
scripts/                  MongoDB, seed, grant, sync ABI, test trình duyệt
docs/                     Tài liệu thiết kế/audit/test/demo, 10 UML và ảnh minh chứng
.local/deployment.json     Địa chỉ, chain, block hash và giao dịch deploy (tự sinh)
TASKS.md                  Trạng thái và điểm tiếp tục công việc
```

## Lệnh kiểm tra

```powershell
npm test                  # Smart Contract + API integration tự khởi động DB/EVM riêng
npm run test:integration   # Chạy riêng bộ tích hợp API
npm run test:browser       # E2E UI + Blockchain/MongoDB riêng, Chrome/Edge headless
npm run test:browser:build # Cùng luồng E2E trên web production đã build
npm run typecheck
npm run lint
npm run build
npm run verify             # Compile + typecheck + lint + contract/API tests + build
npm run demo:check         # Kiểm tra đọc-only API/MongoDB/Web/Hardhat/bytecode trước buổi demo
npm run demo:check:test    # Test độc lập cho logic demo-preflight (không cần chạy dịch vụ)
npm run demo              # Xác minh dịch vụ đang chạy và hiển thị URL demo (không reset/seed/deploy)
npm run audit:checks       # Ghi stdout, thời gian và exit code thực vào docs/evidence
npm run audit:browser      # Dev + production browser tests, chụp ảnh minh chứng thật
npm run submission         # ZIP mới: D:\NFT-Event-Ticketing-FINAL-SOURCE.zip
npm run submission:verify  # Giải nén riêng, SHA-256/secret scan, npm ci/build/typecheck/contract+unit
```

Chạy compile trước tests ở một checkout mới. Browser test tự dùng Chrome/Edge đã cài trên Windows; hoặc đặt `CHROME_PATH`. Trên máy khác cần cài Chromium qua `npx playwright install chromium`. Ảnh QA nằm ở `.local/browser/`; chạy audit:browser để tạo ảnh bàn giao trong `docs/evidence/`. Dữ liệu test không sử dụng MongoDB demo hay contract demo. Số test và kết quả mới đọc tại báo cáo audit, không dùng số lượng cũ trong mô tả lịch sử làm PASS mới.

Kết quả thực tế và giới hạn kiểm chứng: [docs/TEST_CASES.md](docs/TEST_CASES.md). Phiên bản chính được khóa trong `package-lock.json`: Node 24.12.0, TypeScript 5.9.3, React 19.3.1, Vite 8.3.8, Tailwind 4.3.5, Ethers 6.17.0, Express 5.3.0, Mongoose 9.12.1, Hardhat 3.21.2, OpenZeppelin 5.6.1, Solidity 0.8.28.

## Reset chain và cấu hình

Hardhat node không lưu chain sau khi tắt. Khi mở node mới: **deploy lại**, khởi động lại API, seed lại; sau đó tải lại web và xóa lịch sử hoạt động của tài khoản local trong MetaMask nếu bị kẹt nonce. `deploy` tự sinh ABI và `.local/deployment.json`; web lấy địa chỉ từ `/api/config`, không có địa chỉ hợp đồng cố định trong source.

MongoDB phân vùng projection theo chain, contract và **block hash của lần deploy**; dữ liệu chain cũ không được dùng làm dữ liệu của chain mới. Không sửa địa chỉ thủ công để dùng lại trạng thái cũ. `npm run seed` tránh tạo lại các sự kiện cùng tên; `npm run seed -- --fresh` tạo một đợt mới với thời gian tương đối từ hiện tại khi cần buổi demo mới.

## Giới hạn đã biết

- Đây là MVP cho testnet/local; chưa có hoàn tiền, hủy sự kiện, thị trường mua bán lại hoặc kiểm toán bảo mật độc lập.
- QR có thời hạn **không chống chụp màn hình tuyệt đối**: bản sao có thể được dùng trước chủ vé trong thời hạn bởi staff hợp lệ. Contract ngăn check-in hai lần; giữ QR kín và tạo mới tại cổng.
- UI hỗ trợ ký bằng tài khoản MetaMask EOA. Contract/API có kiểm tra ERC-1271 nhưng chưa có UI tích hợp ví smart account.
- Metadata dùng MongoDB/API tập trung, có thể sửa, chưa có IPFS/content hash. Thay địa điểm/mô tả cần thông báo người tham dự ngoài hệ thống.
- Danh sách sự kiện lọc sau khi đọc chain; phù hợp đồ án, chưa tối ưu cho số lượng rất lớn. Trang staff chọn tối đa 50 sự kiện, lịch sử gần nhất 20; API có phân trang.
- Local chưa có explorer. Sepolia có cấu hình tùy chọn; chưa deploy/kiểm chứng với ví thật trên Sepolia.
- Hộp thoại MetaMask thực và camera vật lý cần kiểm tra thủ công theo tài liệu demo.

Gói cuối và receipt/verification JSON nằm cạnh dự án tại `D:\NFT-Event-Ticketing-FINAL-SOURCE.*`. Script không dùng ZIP cũ và không mang DB runtime/.env/node_modules vào ZIP. Hướng dẫn cài cache offline trong kiểm tra chỉ áp dụng máy audit; máy mới cần mạng lần đầu.

Chi tiết: [kiến trúc](docs/ARCHITECTURE.md), [API](docs/API.md), [hợp đồng](docs/SMART_CONTRACT.md), [triển khai](docs/DEPLOYMENT.md), [UML](docs/UML.md).
