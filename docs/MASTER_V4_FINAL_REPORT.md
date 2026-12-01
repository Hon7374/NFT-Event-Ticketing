# NFTicket · Báo cáo nghiệm thu V4

## 1. Kết luận

Mục đích bàn giao là chạy demo local có thể tái lập và cung cấp bằng chứng để reviewer tự kiểm tra. Quyết định theo tiêu chí bảo mật nghiêm ngặt là **HOLD**. Các gate chức năng, đóng gói và thiết bị được đánh giá riêng ở mục 16. Thời điểm chốt ngày 28/11/2026. Bên nhận dùng gói REVIEW để có cả mã lẫn log gốc.

## 2. Baseline

Bản sao tại `D:\NFTicket-V4-20261127\backup` và manifest SHA-256 độc lập bảo vệ 158 file nguồn và 760 file hồ sơ. Đã kiểm tra bảy checksum của release V3, so log và đóng gói V4 trong thư mục mới. Baseline V4 chạy mới từ lockfile V3 với Hardhat, MongoDB thật và Chromium cô lập. 32 contract + 35 API + 6 frontend + 28 browser dev + 28 browser build + 2 preflight + 6 release = 137. Audit production bằng 0, full audit ghi 8 HIGH, 9 MODERATE, 1 LOW. Số RPC baseline của trang 12 NFT trong một event là 31. Lượt release cuối vẫn đo 31 RPC, gồm 26 eth_call, khi trả 12 NFT cùng một sự kiện. Số liệu đo và phiên bản nằm trong [ledger baseline](evidence/master-v4/baseline-logs/commands.json) và [kiểm kê](evidence/master-v4/inventory.json).

## 3. Phát hiện bảo mật và độ tin cậy

| Mức | Vị trí | Điều kiện, tác động và xử lý |
| --- | --- | --- |
| HIGH, mở | GHSA-mrhx-c7xc-m3w5, `packages/contracts/package.json`, lockfile | Kiểm tra collection quá lớn bằng Zod chịu ảnh hưởng có thể làm cạn bộ nhớ. Nhánh Hardhat local dùng Zod 3.25.76. API dùng Zod 4.6.7 và giới hạn JSON 24 KiB. Giữ RPC dev trên loopback, chỉ dùng input tin cậy cho build/test. Full audit vẫn ghi HIGH. |
| MODERATE, một phần | GHSA-g3hv-75wg-m249 và GHSA-3g3m-2fjr-6pw4, lockfile | Công cụ khớp mẫu/tìm tệp xử lý pattern và cây thư mục. Bộ ESLint cập nhật nhánh minimatch; các nhánh Mocha/glob vẫn chịu ảnh hưởng. Tránh nhận mẫu hoặc cây file tùy ý từ người ngoài trong job dùng các công cụ này. |
| LOW, mở | GHSA-g7r4-m6w7-qqqr, tsup → esbuild | Ảnh hưởng dev server esbuild trên Windows. API build qua tsup; sản phẩm phục vụ API bằng Express. Không mở esbuild dev server cho nguồn không tin cậy. |
| MEDIUM, đã sửa | `apps/api/src/server.ts`, `shutdown.ts` | Ngắt DB trong khi HTTP/sync còn dùng có thể làm công việc thất bại. V4 chờ drain, có deadline và ghi phase khi bị buộc dừng. |
| MEDIUM, đã sửa | `apps/api/src/services/indexer.ts` | Reorg giữa hai batch có thể để prefix cũ đi cùng cursor mới. So hash block liền trước khi chạy batch kế tiếp. Khi thiếu cursor, tìm projection còn dở và dọn theo đúng scope. |
| MEDIUM, đã sửa | `apps/web/src/pages/Checkin.tsx` | Sau khi API xác minh, transaction vẫn có thể revert. Xóa trạng thái đã xác minh và tải lại lịch sử ở cả nhánh thất bại để staff có thể xử lý vé kế tiếp. |
| LOW, đã sửa | `scripts/handoff.py` | Log đúng checksum nhưng của mã khác có thể gây nhầm phiên bản. Đóng gói đối chiếu manifest của mọi lượt chính thức, lấy kết quả cuối của từng lệnh, giữ nhật ký tất cả lượt. |

Danh mục dependency, phiên bản, đường dẫn bắc cầu, điều kiện và nguồn upstream nằm trong [hồ sơ advisory](evidence/master-v4/advisories.json). Người đọc có thể đối chiếu trực tiếp phạm vi bản vá do upstream công bố. [GitHub Advisory Database](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)

## 4. Khắc phục dependency

Thử `npm audit fix --package-lock-only --ignore-scripts` trong bản sao manifest. Lockfile npm tạo cập nhật TypeScript ESLint 8.72.2 → 8.74.0, minimatch của lint 10.2.6 → 11.0.9 và các bản patch liên quan. Giữ Hardhat 3.21.2, plugin ethers 4.2.2. Bản thử nâng đồng bộ các plugin lên latest và bản thử npm dedupe vẫn báo 8 HIGH, 3 Moderate, 1 Low. Bản thử không thay vào toolchain nghiệm thu. Đã tra phiên bản hiện hành bằng npm registry. Hardhat 3.23.0 và plugin ethers 4.2.3 vẫn khai báo Zod ^3.23.8. Upstream ghi bản vá từ 4.6.6. Tám gói HIGH phản ánh đường phụ thuộc tới cùng advisory Zod.

Toàn cây V4 có 0 Critical, 8 High, 3 Moderate, 1 Low. Production có 0 phát hiện. Cô lập toolchain làm giảm mức tiếp xúc, nhưng điều kiện strict vẫn chưa đạt. [Thử nghiệm lockfile](evidence/master-v4/dependency-trials/commands.json) · [Audit và dependency tree cuối](evidence/master-v4/release-final/commands.json)

## 5. Graceful shutdown

SIGTERM/SIGINT dùng chung một promise. Ngừng timer, chuyển về draining, ngừng nhận kết nối, để HTTP hiện hành kết thúc và thu hồi keep-alive rỗi. Đợi sync đang chạy, khóa sync mới, rồi ngắt MongoDB và giải phóng RPC. Lỗi khi dọn một dependency vẫn cho phép thử dọn phần còn lại. Quá `SHUTDOWN_TIMEOUT_MS` tiến trình đóng kết nối và thoát 1. Lần khởi động sau replay từ trạng thái bền.

Bản thử đầu phát hiện idle keep-alive sau request làm hết hạn chờ; bản sửa thu hồi kết nối vừa trở nên rỗi. Đã giữ cả log lỗi và log sau sửa. Ca tiến trình thật sử dụng IPC chỉ trong harness Windows để gọi hai signal listener đã đăng ký. Thử cho RPC trả lời sau tín hiệu, giữ RPC qua deadline, dừng mongod và khởi động lại API trên cùng DB. So từng cặp transactionHash/logIndex và loại event. [Harness tiến trình](evidence/master-v4/tools/process-acceptance.mjs.txt) · [Bằng chứng chạy](evidence/master-v4/final-process2/commands.json)

## 6. Readiness và phục hồi

| Endpoint | Phụ thuộc và hành vi |
| --- | --- |
| GET /api/live | Vòng lặp HTTP. Trả 200 nếu request tới được Express, kể cả khi draining. |
| GET /api/health | Ping Mongo có timeout, kiểm tra chain, receipt deploy, code và lỗi sync gần nhất. 503 khi dependency lỗi; có thể báo syncing trong lúc sync bình thường. |
| GET /api/config | Chỉ cần chain/deployment chính xác. Không xuất RPC credential. |
| POST /auth/nonce, /auth/logout; GET /metadata/events/:metadataId | Mongo và scope cấu hình. Có thể tiếp tục khi RPC ngừng. eventId trong metadata là liên kết off-chain quan sát gần nhất. |
| POST /auth/verify; GET /auth/me | Mongo cho nonce/session, chain cho vai trò. |
| GET /events, /events/:id, /tickets/:tokenId, /tickets/owner/:address | Chain là nguồn sở hữu, trạng thái, giá, nonce. Mongo bổ sung metadata theo scope, organizer và URI khớp. Có fallback khi metadata chưa có. managed/staff yêu cầu session và quyền hiện hành. |
| POST /events; PUT /events/:id; POST /events/drafts/:metadataId/publish | Session, DB và quyền trên chain. Publish so receipt, event và chờ sync. |
| POST /checkin/verify | Session, staff hiện hành, EIP-712 và chain. Bản ghi verified chỉ ghi nhận lần kiểm tra. |
| GET /checkin/history, /statistics/overview, /statistics/events/:id; POST /sync | Session, DB và RPC. Chờ promise sync trước khi trả projection; lỗi trả 503. |
| Khi nhận tín hiệu dừng | Kết nối mới bị ngừng nhận. Với request còn đến Express, API ngoài liveness trả 503 SERVICE_DRAINING. |

Đối với route cần chain, một probe deployment thành công được dùng chung tối đa một giây và gộp probe đồng thời. Vai trò, owner, nonce và chữ ký được kiểm tra ở nghiệp vụ. Có cửa sổ tối đa một giây giữa các lần xác minh deployment trên route dùng cache; health/config kiểm tra trực tiếp. MongoDB mất kết nối được driver phát hiện qua heartbeat và lỗi truy vấn. Indexer lỗi không cấm đọc config. Khi DB và chain phục hồi, session trước đó vẫn đọc dữ liệu đúng scope. Test kiểm tra startup với cursor thiếu, các điểm cắt sau mỗi thao tác dọn, draft, scope khác, restart và không lặp log. Full rebuild vẫn có chi phí tỷ lệ với chiều dài lịch sử.

Cùng ca DB/session/replay trên fixture riêng mất 4.333 ms ở baseline và 4.215 ms ở lượt release đầu. Đây là thời gian cả ca, gồm tạo fixture, dừng/khởi động DB và kiểm tra sau phục hồi. Không quy phần chênh lệch cho một tối ưu. Trong ba lượt chạy tiến trình thật, mã thoát lúc Mongo ngắt có thể là 0 nếu không còn công việc phụ thuộc, hoặc 1 khi sync đang chạy thất bại/quá hạn. Mỗi lượt đều khởi động lại và so 17 projection. [Lượt 1](evidence/master-v4/final-process/commands.json) · [Lượt 2](evidence/master-v4/final-process2/commands.json) · [Lượt 3](evidence/master-v4/final-process3/commands.json)

## 7. Hai staff cùng check-in

Trong E2E, tắt automine ở EVM cô lập để giữ hai giao dịch hợp lệ cùng pending, đổi thứ tự thực thi bằng priority fee. Khi UI thắng, UI chờ receipt rồi mới báo thành công. Khi UI thua, receipt của UI bằng 0, đối thủ bằng 1, nonce bằng 1, used bằng true, history có một dòng confirmed, rồi UI xác minh được vé khác mà không tải lại. Log có cả hai hash. API test bổ sung chuyển chủ, đổi nonce, thu hồi staff và hết hạn giữa lần verify và lúc thực thi. EIP-1193 bridge dùng signer trên EVM test. Chưa nghiệm thu người thao tác thật hoặc giao dịch thay thế/hủy trong MetaMask thật. Browser local còn thử từ chối ký giao dịch, hủy bằng giao dịch cùng nonce, gửi lại với phí cao hơn, đổi chain và ngắt ví trong khi chờ. Kiểm tra receipt thật, used/nonce và thông báo tương ứng của UI. Các lỗi timeout/thử tranh cổng trước khi sửa vẫn còn trong ledger chẩn đoán.

Trong bản thử đầu, ethers bọc kết quả gửi contract thành một đối tượng không giữ block bắt đầu dò transaction thay thế. Giao dịch hủy đã được mine nhưng UI vẫn chờ hash ban đầu. V4 lấy block ngay trước khi gửi, dùng nó để dò receipt cùng sender/nonce và kiểm tra trạng thái giao dịch thay thế.

## 8. Benchmark

Harness dùng MongoDB và EVM thật qua loopback, warm-up rồi chạy hai vòng. Mỗi workload và mức concurrency có limiter mặc định độc lập. Lưu từng độ trễ và status, p50/p95, trung bình, request/s, timeout, 429, số RPC, truy vấn Mongoose (không gồm mọi lệnh nội bộ của driver), CPU/RSS tiến trình Node. p99 chỉ báo khi nhóm có ít nhất 100 mẫu. Dataset 10, 100 và 1.000 sự kiện được seed riêng. Log có cấu hình, phần cứng và workload. Đây là tải HTTP trên một máy phát triển; một số lượt trùng lịch CI, và 1.000 event chỉ chạy các phép đọc có giới hạn. Số người đồng thời trên mạng công cộng chưa được đo. Dữ liệu thanh toán, quyền, fallback và thời điểm vẫn đọc từ chain.

Tái lập một lượt trên checkout độc lập đã cài và compile bằng PowerShell. Các biến chỉ áp dụng cho tiến trình benchmark. Để xem dữ liệu trước/sau, mở trường `benchmarkConfig` và `sourceManifestSha256` của từng command ledger.

```powershell
$env:NFTICKET_BENCH_LOAD = '1'
$env:NFTICKET_BENCH_EVENTS = '100'
$env:NFTICKET_BENCH_CONCURRENCY = '1,5,10'
$env:NFTICKET_BENCH_SAMPLES = '12'
npm.cmd run benchmark -- --label=review100
```

| Sự kiện | HTTP song song | Workload | p50 trước → sau (ms) | p95 trước → sau (ms) | req/s trước → sau | Mongo / request trước → sau |
| ---: | ---: | --- | ---: | ---: | ---: | ---: |
| 10 | 1 | search | 46.6 → 63.9 | 49.8 → 105.0 | 21.4 → 14.6 | 10.0 → 1.0 |
| 10 | 25 | staff | 698.1 → 547.6 | 728.6 → 587.1 | 34.2 → 42.5 | 11.0 → 2.0 |
| 100 | 5 | search | 857.2 → 644.4 | 907.0 → 938.8 | 5.7 → 6.5 | 100.0 → 5.0 |
| 100 | 10 | filter | 1491.7 → 1220.0 | 1643.9 → 1326.9 | 5.9 → 7.0 | 100.0 → 5.0 |
| 100 | 1 | dashboard | 391.8 → 388.5 | 487.0 → 461.4 | 2.5 → 2.5 | 104.0 → 9.0 |
| 1000 | 10 | wallet | 289.4 → 329.1 | 299.1 → 342.1 | 28.1 → 25.6 | 1.0 → 1.0 |
| 1000 | 50 | health | 4815.5 → 585.2 | 4941.6 → 619.6 | 10.0 → 82.5 | 0.0 → 0.0 |
| 10 | 100 | health | 1027.7 → 1060.7 | 1233.1 → 1120.5 | 80.7 → 87.2 | 0.0 → 0.0 |

Bảng lấy trung bình chỉ số của hai vòng, mỗi phiên bản có 4174 request đo trong ma trận đối chiếu; V4 có 0 lỗi. [Bảng đầy đủ trước/sau](evidence/master-v4/benchmark-summary.json). Mỗi lượt có file load JSON chứa từng mẫu. Benchmark ở 100 event từng hoàn thành toàn bộ HTTP rồi thất bại ở giao dịch đo gas do đồng hồ của block khi estimate đã vượt deadline. Đã sửa thứ tự đo gas trước khi chạy tải dài, giữ lượt lỗi và chạy lại cùng fixture. Chữ ký hết hạn bị contract từ chối đúng quy tắc.

Timing giao dịch một vé trong harness cuối (ms): gửi 105.2, chờ receipt 14.3, sync gồm cả backlog 724.4. Xác minh qua HTTP được đo độc lập trong workload verify.

## 9. Automated verification

Các số đếm dưới đây tính mỗi suite và mode một lần. Lượt aggregate, integration, repeat và rebuild ZIP là kiểm tra lặp lại. Các log có cwd, UTC, thời lượng, exit code, SHA-256 và manifest nguồn. Các lần chạy E2E song song từng tranh cổng local và dừng trước khi mở giao diện. Bộ kiểm chứng cuối chạy tuần tự trên checkout riêng. Hai lỗi pilot được lưu làm chẩn đoán: kiểu khóa nullable của Mongoose/Promise API không phù hợp target ES2022 và keep-alive quá hạn lúc shutdown. Các bản pilot có thay đổi trong lúc chạy nên chỉ dùng cho lịch sử chẩn đoán. Các lượt nghiệm thu cuối dùng checkout độc lập và fingerprint của mã chạy.

| Suite | Baseline | V4 | Exit code V4 |
| --- | ---: | ---: | ---: |
| contract | 32 | 32 | 0 |
| api | 35 | 40 | 0 |
| frontend | 6 | 6 | 0 |
| preflight-unit | 2 | 2 | 0 |
| release-unit | 6 | 7 | 0 |
| browser-dev | 28 | 34 | 0 |
| browser-built | 28 | 34 | 0 |

Tổng **137 → 155**. Asset production chưa nén HTTP: 1124892 → 1125005 byte. Các lượt API, browser dev và build đạt ba lần trên cùng fingerprint. [Toàn bộ lệnh cuối](evidence/master-v4/release-final/commands.json) · [Lặp lần 2](evidence/master-v4/release-repeat2/commands.json) · [Lặp lần 3](evidence/master-v4/release-repeat3/commands.json).

## 10. Tương thích

Contract Solidity, ABI, typed data, storage layout và schema/index của Mongo giữ định dạng V3. So sánh bytecode biên dịch trước/sau và hash deployment gốc trong [hồ sơ tương thích](evidence/master-v4/compatibility.json). Script deploy sinh cùng comment như lệnh compile để tránh làm ABI source dirty. Cấu trúc response API hiện có được giữ; thêm liveness và phản hồi khi draining. Phần frontend sửa trạng thái check-in sau giao dịch thất bại. Thử nghiệm thực thi ở DB và blockchain riêng.

## 11. Manual acceptance và triển khai

**NOT TESTED trong V4** cho MetaMask thật, camera vật lý, hai người, hai thiết bị, điện thoại, Sepolia và HTTPS public. Hồ sơ V3 trở về trước gồm 14 ca extension và 5 ca camera là bằng chứng lịch sử. Chuẩn bị Admin #0, Buyer #1, Staff #2 trên Hardhat Local và thêm một staff cho ca tranh chấp. Xem [checklist và nơi ghi nhận](MANUAL_ACCEPTANCE.md) và [hướng dẫn Sepolia](DEPLOYMENT.md). Mainnet ngoài phạm vi.

## 12. Giới hạn

Full dependency audit còn HIGH. Indexer một writer cho mỗi scope. Reorg lớn cần dựng lại projection. Trang lọc duyệt chuỗi đầy đủ, Mongo đọc metadata theo nhóm tối đa 20; staff vẫn kiểm quyền per event. Giao dịch bằng ETH và cổng soát trên public chain còn phụ thuộc phí, thời gian xác nhận và availability. QR còn hạn có thể bị chuyển ảnh. Sự cố sau API verify vẫn có thể làm giao dịch revert. Giao dịch thay thế, hủy và đổi/disconnect ví giữa pending trên thiết bị thật chưa có số liệu V4.

## 13. File thay đổi

Xem [manifest thay đổi có SHA-256 và lý do](evidence/master-v4/changes.json). Manifest nguồn phát hành gồm cả tài liệu ở [source-files.json](evidence/master-v4/source-files.json); manifest trong mỗi archive xác minh cả payload đã đóng gói. Tệp bằng chứng V4 được liệt kê theo đường dẫn, byte và hash trong [evidence index](evidence/master-v4/latest.json).

## 14. Phát hành và tái lập

Bốn gói DEMO, SUBMISSION-SOURCE, EVIDENCE và REVIEW có hậu tố V4. REVIEW chứa toàn bộ tập tin của SOURCE và EVIDENCE. Kiểm chứng chính archive gồm CRC, đường dẫn, symlink, file thiếu/thừa/trùng, hash, giải nén độc lập, scan văn bản/ảnh và đối chiếu lại từng file. SOURCE đi qua npm ci/build (gồm compile), typecheck, lint, các test và cả hai mode browser. DEMO đi qua cài sạch, deploy, API thật, preflight, seed và ba thẻ sự kiện hiển thị. Byte/SHA-256 của archive cuối và kết quả rebuild nằm cạnh ZIP trong `NFTicket-verification.json` và `NFTicket-FINAL-HANDOFF-REPORT.md`. Bản sao báo cáo nằm trong ZIP nên hash của chính ZIP được ghi sau khi đóng gói.

Để lặp ca tiến trình riêng, chép harness process-acceptance.mjs.txt sang file .mjs ở thư mục gốc của một checkout kiểm thử đã build; chạy bằng Node với MongoDB binary và Chromium dùng trong bộ test. Harness gọi deploy/seed trong checkout này. Bộ test cho transaction thay thế đã tích hợp vào scripts/browser-test.ts.

Chạy local theo [DEMO_README](DEMO_README.md). Muốn kiểm tra lại release sau khi cài dependencies tại root, dùng `python scripts/handoff.py verify --output <thu-muc-bon-ZIP> --rebuild --ocr`. OCR cần Tesseract.

## 15. Phương án đã cân nhắc

Không thay Zod 3 bằng Zod 4 trái semver của consumer, hoặc coi thay phạm vi npm audit là đã vá lỗi. Không thêm distributed locking, journal cho từng block, collection search mới hoặc cache quyền. Full rebuild có chi phí nhưng giữ được cách khôi phục đã thực nghiệm. Chưa đưa refund, escrow hay emergency pause vào contract; các nghiệp vụ này cần quy tắc sở hữu, thanh khoản và migration riêng.

## 16. Quyết định nghiệm thu và phản biện

| Gate | Ý nghĩa |
| --- | --- |
| A · Mã nguồn | **PASS**. Xét lỗi mã sản phẩm, typecheck, lint, build và tính nhất quán tài liệu. |
| B · Chức năng | **PASS local**. Xét contract, API, consumer, browser, race, restart và recovery local. |
| C · Bảo mật nghiêm ngặt | **HOLD**. Bản vá upstream công bố nằm ngoài dải Zod mà Hardhat hiện hành yêu cầu. |
| D · Gói phát hành | Trạng thái độc lập từ verification sidecar của chính bốn ZIP. |
| E · Thiết bị/public | **NOT TESTED** trong V4. |

| Câu hỏi bảo vệ | Trả lời từ hệ thống |
| --- | --- |
| 1. Vì sao dùng blockchain? | Quyền sở hữu và trạng thái đã dùng có thể kiểm lại qua contract và receipt. |
| 2. Vì sao ERC-721? | Mỗi mã vé có tokenId, chủ, nonce và một lần vào cổng. |
| 3. Vì sao chưa chọn ERC-1155? | Phù hợp hạng vé đồng nhất, nhưng cần thêm quy ước để theo dõi từng vé như mô hình này. |
| 4. EIP-712 bảo vệ gì? | Người mua ký dữ liệu có tên miền, chain và contract, không trả phí để tạo QR. |
| 5. Nonce chặn replay thế nào? | Transfer, invalidate hoặc check-in làm proof trước đó mất hiệu lực. |
| 6. Hai staff quét cùng mã? | EVM tuần tự hóa; chỉ một giao dịch có thể tiêu nonce và phát log confirmed. |
| 7. Nếu UI thua? | Hiện lỗi giao dịch, bỏ trạng thái xác minh cũ, đọc lại history và cho quét vé kế. |
| 8. Nếu QR bị chụp? | Người cầm bản chụp có thể xuất trình trước khi hết hạn; chữ ký và nonce ngăn giả mạo và dùng lại. |
| 9. Khi Mongo mất? | Chain giữ trạng thái vé. Endpoint cần DB báo lỗi, sau reconnect indexer bù lịch sử trong scope. |
| 10. Reorg làm gì? | Có thể thay block/log trước đó; cần đối chiếu hash với chuỗi canonical. |
| 11. Indexer hồi phục ra sao? | Dựa cursor/prefix, dấu ghi dở và log on-chain để dựng lại projection; dọn riêng scope. |
| 12. Vì sao chưa dùng IPFS? | Metadata hiện qua HTTP/Mongo; pinning, persistence và quyền cập nhật là quyết định vận hành riêng. |
| 13. Vì sao chưa refund? | Organizer có thể đã rút doanh thu; cần escrow và quy tắc trả cho ai sau chuyển nhượng hoặc sử dụng. |
| 14. Phi tập trung tới đâu? | NFT, tiền và check-in ở contract; session, metadata, frontend, RPC và indexer có phụ thuộc tập trung. |
| 15. Advisory ở toolchain nghĩa gì? | Đồ thị build/test và production khác nhau; full audit vẫn bao gồm các dependency công cụ. |
| 16. Shutdown bảo vệ dữ liệu thế nào? | Dừng nhận việc và giữ DB/provider cho request và sync đang chạy tới deadline. |
| 17. Quy mô đã chứng minh? | Chỉ các fixture, mức concurrence và tỷ lệ lỗi trong bảng benchmark ở mục 8. |
| 18. Vì sao Hardhat chưa đủ cho production? | Không mô hình hóa đầy đủ mạng public, phí, finality, nhiều node và SLA. |
| 19. E2E khác thiết bị thật ở đâu? | E2E có giao dịch EVM thật nhưng dùng bridge tự động; cảm biến và giao diện extension cần người/thiết bị. |
| 20. Giới hạn lớn nhất? | Advisory HIGH, một writer indexer, lọc O(N), QR có thể chia sẻ và thiếu signoff public/thiết bị. |
