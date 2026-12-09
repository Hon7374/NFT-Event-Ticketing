# NFTicket — vé sự kiện ERC-721

## V6.3.1 · Nghiệm thu học thuật trên Hardhat Local

Dùng Node.js 22.13 trở lên. Từ thư mục gốc của kho mã trên Windows, chạy:

```powershell
npm.cmd ci
$env:MONGODB_URI = 'mongodb://127.0.0.1:27017/nfticket_v631_demo'
npm.cmd run start:local
```

Mở `http://localhost:5173`. MetaMask dùng RPC `http://127.0.0.1:8545`, chain ID `31337` và tài khoản Hardhat thử nghiệm. Chỉ thêm `-- --seed` vào lệnh khởi động khi tạo sandbox mới. Trình khởi động kiểm tra manifest V4 và các cổng trước khi dùng lại một phiên đang chạy.

- [Hướng dẫn demo V4](docs/DEMO_V6_3.md)
- [PDF nghiệm thu](docs/evidence/v6.3.1-academic/NFTicket-UI-UX-FINAL-REVIEW-V6.3.1.pdf) và [gói REVIEW](docs/evidence/v6.3.1-academic/NFTicket-V6.3.1-ACADEMIC-REVIEW.zip)
- [Biên bản kiểm thử thiết bị](docs/evidence/v6.3.1-academic/MANUAL_ACCEPTANCE.md) và [các điều kiện triển khai còn mở](docs/MASTER_V6_3_1_FINAL_REPORT.md)

Các hướng dẫn phiên bản trước được lưu bên dưới.


## V6.3 · Demo tài chính Hardhat Local

V6.3 dùng V4 và Safe 2/3 với ETH giả lập. Buyer gửi khiếu nại kèm bằng chứng riêng tư, hội đồng duyệt quyết định, và chủ vé tự nhận hoàn tiền theo tỷ lệ đã được chốt. Xem [hướng dẫn chạy](docs/DEMO_V6_3.md), [quản trị tài chính](docs/architecture/FINANCIAL_GOVERNANCE_V6_3.md) và [báo cáo nghiệm thu](docs/MASTER_V6_3_FINAL_REPORT.md).

## V6.1 · Ứng viên kiểm toán

V6.1 cập nhật thứ tự mint theo lô, chia sẻ lượt đọc dữ liệu sự kiện ở cùng block và thêm giới hạn check-in theo ví đã xác thực. Hồ sơ ghi phạm vi thực nghiệm và các điều kiện production còn mở. [Báo cáo V6.1](docs/MASTER_V6_1_FINAL_REPORT.md) · [Theo dõi nghiệm thu](docs/MASTER_V6_1_TASKS.md) · [Demo local](docs/DEMO_README.md)

## V6 · Candidate

V6 bổ sung hủy sự kiện, hoàn tiền cho chủ NFT và escrow chờ quyết toán trên một deployment riêng. V5.1 vẫn có tài liệu và nhánh bảo toàn độc lập. [Báo cáo và trạng thái nghiệm thu V6](docs/MASTER_V6_FINAL_REPORT.md).

Với môi trường thử cô lập, chạy `npm ci`, `npm run compile`, `npm run chain` và `npm run deploy:v2`. Chọn `CONTRACT_VERSION=2` cho API rồi khởi động MongoDB và `npm run dev`. Trên Windows PowerShell có thể dùng `npm.cmd` cho các lệnh trực tiếp. CLI V2 yêu cầu chain localhost 31337 và ghi `.local/deployment-v2.json`.

## V5.1 · QR ảnh và camera

Bản bảo toàn V5.1 có [báo cáo nghiệm thu riêng](docs/MASTER_V5_1_FINAL_REPORT.md). Xem [hướng dẫn demo](docs/DEMO_README.md). Các báo cáo V5 và V5-QR ghi lại lần phát hành trước.


**Lịch sử V5-QR.** [Phạm vi và kết quả ở thời điểm đó](docs/REVIEW_V5_QR.md). Các mục V5 bên dưới thuộc lần đóng băng trước.

## Nghiệm thu V5

Bắt đầu tại báo cáo V5 và thư mục docs/defense. Các mục V4 bên dưới ghi lại lịch sử. [Báo cáo V5](docs/MASTER_V5_FINAL_REPORT.md).


Mốc V4 ngày 28/11/2026. Gói REVIEW gồm mã nguồn, tài liệu và toàn bộ minh chứng đã chọn. Trạng thái từng gate, số liệu và cách tái lập nằm trong [báo cáo V4](docs/MASTER_V4_FINAL_REPORT.md). Các kết quả V2/V3 bên dưới là mốc lịch sử.

Kết quả kiểm tra ngày 27/11/2026, trạng thái nghiệm thu và giới hạn triển khai nằm trong [báo cáo Master V3](docs/MASTER_V3_FINAL_REPORT.md).

Ứng dụng tiếng Việt cho học phần Lập trình Blockchain tại Trường Đại học Điện lực (EPU): tạo sự kiện, mua vé bằng ETH thử nghiệm, quản lý NFT, ký QR EIP-712 và check-in bằng giao dịch của nhân viên. API không giữ khóa của người dùng. React + Express/MongoDB + Solidity/Hardhat; Blockchain quyết định quyền, vé và doanh thu.

Bản tối ưu V2 ngày 15/11/2026 giữ nguyên Solidity, ABI, EIP-712, schema và luồng QR/camera. API đọc trực tiếp trang không lọc và dùng chung metadata trong một request owner. Đã thay toolbox bằng 5 plugin đang dùng; không nâng version dependency còn lại. Kết quả V2 ở [test](docs/FINAL_TEST_REPORT.md), [so sánh](docs/OPTIMIZATION_COMPARISON.md), [review](docs/OPTIMIZED_FINAL_REVIEW.md), [đóng gói](docs/PACKAGING_REPORT.md). Minh chứng cũ được bảo toàn trong ZIP EVIDENCE; 19 ca thiết bị lịch sử không được tính thành lần chạy mới. Human signoff hai người vẫn **NOT TESTED**.

## Cài mới trên Windows / PowerShell

Node.js >=22.13 (đã kiểm chứng Node 24.12.0), npm, Python 3 cho đóng gói; Chrome/Edge hoặc Chromium cho E2E. Giải nén SOURCE; giải nén EVIDENCE vào cùng thư mục để xem minh chứng/lịch sử. Chỉ SOURCE đã đủ cài/build/test sản phẩm.

```powershell
npm ci
Copy-Item .env.example .env
npm run compile
```

Nếu đã có `.env`, giữ cấu hình hiện có. Lần đầu cần mạng để tải dependency, solc và mongod. Chọn một cách chạy MongoDB ở terminal riêng:

```powershell
docker compose up -d mongo
# Hoặc, nếu cổng 27017 chưa có MongoDB:
npm run mongo
```

`npm run mongo` chạy mongod thật, lưu `.local/mongo`; giữ terminal mở. Không dùng đồng thời hai mongod trên cùng cổng/thư mục dữ liệu.

```powershell
# Terminal khác: CHỈ khi chưa có node cần giữ
npm run chain
# Sau khi node sẵn sàng, CHỈ cho môi trường mới chưa deploy:
npm run deploy
# Sau deploy:
npm run dev:api
```

```powershell
# Terminal web (API đã ready)
npm run dev:web
# Tùy chọn CHỈ cho dữ liệu demo mới: npm run seed
```

Web http://localhost:5173; API http://localhost:4000/api/health. Có thể dùng `npm run dev` để chạy API/web sau Mongo/chain/deploy. Với workspace đang có dữ liệu, tái sử dụng dịch vụ và deployment hợp lệ; **không restart Hardhat, deploy hoặc seed lại chỉ để chạy kiểm tra**. Node local nằm trong bộ nhớ, tắt node sẽ mất chain hiện tại. Không xóa Mongo volume.

## Ví local và demo

Thêm mạng Hardhat Local: RPC `http://127.0.0.1:8545`, chainId `31337`, symbol ETH. Trong ví test riêng, nhập tài khoản local từ terminal Hardhat của chính môi trường đang chạy; tự nhập khóa, không gửi vào chat/source. #0 Admin/Organizer (`0xf39F…2266`), #1 Buyer (`0x7099…79C8`), #2 Staff (`0x3C44…93BC`). Chỉ dùng ETH local.

1. Admin kết nối, ký đăng nhập, tạo sự kiện có thời gian bắt đầu trong 1 giờ tới và vẫn đang mở bán; cấp Staff cho event.
2. Buyer mua vé bằng exact ETH, đợi receipt và mở Vé của tôi; NFT mint trong cùng giao dịch mua.
3. Buyer tạo QR (90 giây). Staff chọn đúng event, quét hoặc dán JSON, kiểm tra rồi xác nhận giao dịch.
4. Chỉ receipt thành công mới báo check-in; quét lại bị từ chối. Admin xem số liệu/lịch sử và rút doanh thu.

Chạy `npm run demo:check` rồi `npm run demo` để kiểm tra dịch vụ đọc-only. Hai lệnh này không tự khởi động, seed, deploy hay reset dịch vụ. [Kịch bản 10–15 phút](docs/DEMO_SCRIPT.md); [kiểm thử thủ công](docs/MANUAL_ACCEPTANCE.md).

## Lệnh kiểm chứng

```powershell
npm run typecheck
npm run lint
npm test
npm run test:browser
npm run test:browser:build
npm run demo:check:test
npm run test:release
npm run build
npm run verify:record
```

Compile trước tests trong checkout mới. API/browser tests tạo EVM và mongod thật riêng; không dùng DB/chain demo. Browser dùng Chrome/Edge đã cài, hoặc `CHROME_PATH`; máy không có trình duyệt cần `npx playwright install chromium`. `verify:record` ghi lệnh, UTC, exit code và SHA stdout ở thư mục lần chạy mới. `NFTICKET_EVIDENCE_DIR` chỉ định thư mục mới; không trỏ vào minh chứng cũ. Các alias `audit:checks`/`audit:browser` cùng dùng runner này.

`npm run submission` tạo ba ZIP trong một thư mục release mới dưới `dist-submission`: DEMO, SUBMISSION-SOURCE và EVIDENCE. `npm run submission:verify -- --ocr --rebuild` đối chiếu manifest, giải nén độc lập, kiểm tra liên kết/evidence và cài, build, typecheck, test từ SOURCE cùng DEMO. Tùy chọn OCR kiểm tra PNG bằng Tesseract. Kết quả, log và manifest nằm cạnh ba gói. [Quy trình đóng gói](docs/PACKAGING_REPORT.md).

## Cấu trúc và tài liệu

`apps/web`: các trang React; `apps/api`: routes/controllers/services/models; `packages/contracts`: Solidity/deploy/test; `packages/shared`: ABI/schema/EIP-712; `scripts`: vận hành/test/release. `.agents` là hướng dẫn phát triển, giữ trong workspace và EVIDENCE, không cần để build.

[Yêu cầu](docs/REQUIREMENTS.md) · [Kiến trúc](docs/ARCHITECTURE.md) · [Contract](docs/SMART_CONTRACT.md) · [MongoDB](docs/DATABASE.md) · [API](docs/API.md) · [10 UML](docs/UML.md) · [Triển khai](docs/DEPLOYMENT.md) · [Test cases](docs/TEST_CASES.md) · [Minh chứng](docs/EVIDENCE_INDEX.md) · [Tiến độ](TASKS.md).

## Lỗi thường gặp và giới hạn

| Triệu chứng | Cách xử lý |
| --- | --- |
| Health không ready / thiếu deployment | Kiểm tra Mongo/RPC và deployment khớp chain đang chạy; không reset dữ liệu để chữa cấu hình |
| EADDRINUSE | Tái sử dụng dịch vụ đang có; chỉ dừng tiến trình do mình sở hữu |
| API lỗi origin/phiên | Mở hostname localhost khớp WEB_ORIGIN; đăng nhập lại bằng đúng ví/mạng |
| Event cũ đã hết bán | Tạo event mới bằng Admin với lịch hiện tại; không sửa ngày DB để giả chain |
| QR hết hạn/nonce cũ | Chủ NFT hiện tại tạo QR mới, không sửa JSON đã ký |
| Camera không mở | Kiểm tra quyền, HTTPS/localhost, thiết bị đang bị chiếm; có nhập JSON nhưng không coi đó là test camera thật |
| NFT chưa có metadata | Chờ indexer hoặc publish lại receipt; không mua lại chỉ vì cập nhật giao diện chậm |

QR có thể bị sao chép/dùng trước trong TTL; metadata tập trung; indexer một writer; chưa deploy public, chưa kiểm toán độc lập. Runtime audit hiện không có cảnh báo, công cụ dev vẫn có advisory được giải thích ở [audit](docs/FINAL_OPTIMIZATION_AUDIT.md). Đây là bản phục vụ nghiệm thu local, không phải cam kết an toàn mainnet.
