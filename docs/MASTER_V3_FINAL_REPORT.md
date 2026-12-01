# NFTicket · Báo cáo Master V3 ngày 27/11/2026

## 1. Kết luận điều hành

Demo local phục vụ bảo vệ đồ án đã có chuỗi minh chứng từ giao dịch, API, trình duyệt và gói cài sạch. V3 sửa khả năng khôi phục projection, kiểm tra đúng deployment và giảm số lần đọc chain ở trang Vé của tôi. Tiêu chí nghiệm thu bao gồm cả toolchain. Vì audit toàn bộ dependency còn báo HIGH, quyết định cho bộ tiêu chí V3 là **HOLD**. Kết quả kiểm thử và xác minh ZIP được đánh giá riêng. Người giao bài có thể dùng ngay gói DEMO để trình diễn trên Hardhat Local.

## 2. Baseline và phạm vi

Workspace thiếu Git. Bản sao độc lập tại `D:\NFTicket-V3-20261127\backup` bảo vệ 157 tệp nguồn và 691 tệp hồ sơ công khai. Manifest ngoài workspace ghi SHA-256 của 848 tệp. Khôi phục một thay đổi bằng cách so hash, sao lưu phiên đang làm và chép riêng tệp từ snapshot. Kho khóa, DB gốc và profile trình duyệt ở ngoài phạm vi sao lưu công khai. Đã ghi hash cấu hình deployment gốc để đối chiếu sau thử nghiệm.

Baseline chạy mới trên checkout sạch, Hardhat và mongod riêng. 32 contract + 31 API + 6 frontend + 27 browser dev + 27 browser production + 2 preflight + 5 release = **130**. Build, lint, typecheck, cài lockfile và demo đều exit 0. Các cảnh báo deprecated khi cài được giữ trong log. React 19.3.1, TypeScript 5.9.3, Vite 8.3.8, Express 5.3.0, Mongoose 9.12.1, MongoDB 8.0.17, ethers 6.17.0, Hardhat 3.21.2, Solidity 0.8.28 và OpenZeppelin 5.6.1. Danh sách file, route, model, index và test ở [inventory](evidence/master-v3/inventory.json). [Nhật ký baseline](evidence/master-v3/before/commands.json).

## 3. Phát hiện và hồi quy

| Mức | Vị trí | Điều kiện, ảnh hưởng và cách xử lý | Kiểm chứng |
| --- | --- | --- | --- |
| HIGH theo npm, mở | `packages/contracts/package.json:11`, lockfile Hardhat và plugin | Zod 3.25.76 nằm dưới nhánh công cụ. Hardhat và plugin Ethers hiện hành vẫn yêu cầu ^3.23.8. Tránh đưa Hardhat RPC và đầu vào build không tin cậy ra ngoài loopback. Cần bản tương thích từ upstream để đóng phát hiện. | Toàn cây 18 mục, gồm 8 HIGH, 9 moderate, 1 low, 0 critical. Nhiều mục là ảnh hưởng bắc cầu của một advisory. Audit bỏ dev bằng 0. |
| MEDIUM, đã sửa | `apps/api/src/services/indexer.ts:22` | Tiến trình có thể dừng sau khi ghi log nhưng trước khi lưu cursor. Nếu chain sau đó reorg, hash tại cursor cũ vẫn đúng và log mồ côi có thể còn trong lịch sử. Kiểm tra phần đuôi sau restart/lỗi và dựng lại projection đúng scope. | Mongo thật chứa dữ liệu ghi dở, EVM snapshot/revert, tạo Indexer mới, kiểm tra log cũ biến mất và số bản ghi ổn định sau lần sync thứ hai. |
| MEDIUM, đã sửa | `apps/api/src/services/chain.ts:22` | Receipt deploy và code có thể cùng hợp lệ nhưng thuộc hai contract khác nhau. Kiểm tra thêm contractAddress và blockNumber trước khi báo sẵn sàng. | Deploy hai contract vào cùng chain, kiểm tra cấu hình ghép sai trả DEPLOYMENT_MISMATCH. |
| MEDIUM, đã sửa | `apps/api/src/app.ts:30` | readyState có thể phản ánh quan sát gần nhất của driver. Health hiện thực hiện ping có timeout 1,5 giây và xét lần sync gần nhất. | Dừng/khởi động mongod, quan sát 503, tạo event trong lúc mất DB, chờ sync phục hồi, đọc managed bằng cookie cũ ba lần và kiểm tra số log. |
| MEDIUM, đã sửa | `scripts/handoff.py:58` | Lượt PASS trước có thể che lượt FAIL sau của cùng lệnh. Bộ đóng gói xét bản ghi cuối theo thứ tự ledger và đối chiếu hash log. Báo cáo lần xác minh tĩnh cũng ghi đúng trạng thái rebuild. | Regression release với chuỗi PASS → FAIL. Rebuild thực từ archive có log ngoài ZIP. |
| LOW, đã sửa | `apps/api/src/services/events.ts`, phương thức tickets | Danh sách đã đọc metadataURI từ event nhưng tiếp tục gọi tokenURI từng NFT. Lấy URI từ chính event trên chain và đọc ownership, nonce, used riêng từng NFT. | So từng vé trả về với chain.ticket dùng tokenURI trực tiếp. Đo tại ba quy mô. |
| LOW, đã sửa | `apps/api/src/controllers/events.ts:35` | Lọc staff phát đồng thời một RPC cho mọi sự kiện. Đọc theo nhóm tối đa 20 mỗi request, lọc trước khi lấy trang. | Browser check-in, API trả danh sách đúng quyền và thứ tự. Bộ lọc toàn danh mục vẫn O(N). |
| LOW, mở | `apps/api/src/server.ts`, shutdown | Server bắt đầu đóng nhưng chưa chờ các request đang xử lý hoàn tất trước khi disconnect DB. Có thể cần thử lại request đọc khi dừng tiến trình. | Chưa đo thời gian drain trong môi trường production. |

Log 24/11 của lỗi 503 cũ ghi test outage đã qua và lỗi xảy ra ở ca lọc tiếp theo, sau một ca phân trang đã thành công. Log đó thiếu mã lỗi JSON, heartbeat và tên lỗi driver tại thời điểm xảy ra. Nguyên nhân chính xác của **request lịch sử** vẫn chưa xác định. Trong V3, 503 khi mất DB và khi indexer chưa phục hồi là hành vi dự kiến. Readiness thể hiện trạng thái tại thời điểm probe. Dịch vụ có thể mất kết nối sau đó. Test mới tự tạo dữ liệu, đăng nhập trong setup và thực sự đọc qua session sau phục hồi. Việc đổi thứ tự test không được dùng làm bằng chứng.

## 4. Các thay đổi triển khai

API giữ metadata, session và index projection trong MongoDB. Khi phải dựng lại projection, indexer xóa cursor trước, giữ log giao dịch làm dấu phục hồi cho đến khi các projection phụ đã được dọn xong. Draft và nội dung metadata được giữ lại. Phạm vi là một writer cho mỗi deployment. Kiểm tra race dùng hai signer được cấp quyền, giữ hai giao dịch pending cho cùng một vé rồi mine trên EVM. Hồi quy kiểm tra receipt, nonce, used, số log và phản hồi UI.

## 5. Quyết định nghiệp vụ và phương án hoãn

| Tính năng | Quyết định |
| --- | --- |
| Vòng đời | Trước saleStart là chưa mở, từ saleStart tới trước saleEnd có thể mua nếu active và còn supply. Paused, sold out và đóng bán là trạng thái bán. eventStart và eventEnd mô tả diễn biến riêng. Check-in cho phép từ một giờ trước sự kiện đến hết eventEnd. Đóng bán không hủy quyền vào cổng. |
| Cancel / refund / escrow | **DEFERRED** tới phiên bản contract mới. Với quyền rút ngay hiện tại, contract có thể thiếu ETH để hoàn tiền. Thiết kế cần khóa doanh thu theo event đến mốc quyết toán, trừ quyền hoàn của vé đã dùng, xác định người sở hữu tại thời điểm claim, ghi nhận một lần, khóa hoặc burn NFT và duy trì khả năng thanh toán toàn bộ nghĩa vụ. Cần chính sách chuyển nhượng và triển khai riêng. |
| Mất khóa organizer / emergency pause | **DEFERRED**. Quyền quản lý theo event thuộc địa chỉ organizer. Chuyển quản lý, timelock, ví nhiều chữ ký và quyền tạm dừng cần chính sách quản trị rõ ràng trước khi thay ABI. |
| Challenge riêng theo cổng | **DEFERRED**. Có thể giảm việc chuyển ảnh QR giữa các cổng nhưng đòi hỏi challenge mới và bước ký tại điểm soát. QR hiện tại cho phép người cầm ảnh còn hạn xuất trình trước. |
| Tìm kiếm / Multicall | Giữ ưu tiên tính đúng của total, fallback metadata và quyền hiện hành. Indexed metadata có thể bỏ sót event chưa có metadata. Multicall yêu cầu contract/phạm vi mạng tương ứng. Chưa có benchmark để chọn một phương án cho tìm kiếm lớn. |

## 6. Bảo mật và ranh giới dữ liệu

Contract kiểm tra role tạo event, chủ event khi chỉnh quyền/rút, giá thanh toán chính xác, thời gian, sức chứa và tối đa 10 vé/lần. Mint có guard và cập nhật số lượng trước callback. Rút theo số dư event, đặt withdrawable về 0 trước external call, revert khôi phục trạng thái khi chuyển thất bại. Check-in tự kiểm tra event, current owner, quyền staff, used, nonce, deadline, cửa sổ thời gian và chữ ký. EIP-712 gắn tên, phiên bản, chainId và verifyingContract. SignatureChecker hỗ trợ EOA và ERC-1271. Transfer tăng nonce, vé used bị khóa chuyển. API login hiện dùng EOA signature. API preflight có thể thành công rồi giao dịch revert khi quyền/nonce thay đổi. UI chờ receipt và số confirmation cấu hình.

Nonce đăng nhập và session gắn deployment, có TTL và được kiểm tra thời hạn trong query. Nonce được consume nguyên tử. Cookie chứa token ngẫu nhiên, DB giữ hash, HTTP-only/SameSite Strict, secure trong production. Router giới hạn tần suất và body 24 KB, kiểm tra origin cho trình duyệt, schema strict cho write và quyền hiện tại trên chain. Publish draft đối chiếu owner, receipt, địa chỉ log, event, URI và số xác nhận. API đọc URL ảnh như dữ liệu, không tải URL do người dùng nhập về backend. Phạm vi kiểm tra là code, cấu hình và hồi quy có kiểm soát.

Nguồn, supply, ownership, nonce, used, doanh thu, quyền và URI là dữ liệu on-chain. Metadata mô tả và ảnh phía sau URI có thể đổi. Mất MongoDB có thể dựng lại log/cursor từ RPC nhưng mất nội dung draft, phiên và lịch sử verify chưa on-chain nếu không có backup. IPFS cần CID phiên bản, pin dự phòng và cơ chế xác minh availability. Đây là thiết kế lai. Zod ứng dụng ở phiên bản 4.6.7. Các bản dev dưới 4.6.6 thuộc phạm vi advisory. [Advisory GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5).

## 7. Hiệu năng

Hai phiên chạy cùng harness, cùng lockfile, warm-up 2 và 10 request tuần tự/workload trên RPC loopback, mongod thật. Dữ liệu gồm 12 NFT của một ví trong cùng event. Trang event số 2 có limit 12. Bảng đính kèm phía dưới lấy trực tiếp từ JSON. p95 tương ứng mẫu cao nhất với n=10. Không đủ mẫu cho p99 có ý nghĩa. Nhiều tiến trình build/test dùng chung máy nên chênh lệch latency gồm cả nhiễu hệ thống. Kết luận có thể lặp lại là số eth_call trên trang vé giảm **38 → 26**. Số query Mongo trang vé vẫn là 1. Chưa đo 10.000 event, người dùng đồng thời hoặc workload search/staff quy mô production.


| Sự kiện | API | p50 trước → sau (ms) | p95 trước → sau (ms) | RPC trước → sau | Mongo/lượt sau | req/s sau | RSS sau (MiB) |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | Trang sự kiện | 31.0 → 32.0 | 35.6 → 35.3 | 3 → 3 | 0 | 32.3 | 233 |
| 10 | Vé trong ví | 151.0 → 124.2 | 161.1 → 156.4 | 44 → 31 | 1 | 7.9 | 235 |
| 100 | Trang sự kiện | 65.8 → 82.0 | 93.7 → 117.6 | 16 → 16 | 12 | 11.9 | 258 |
| 100 | Vé trong ví | 141.7 → 125.6 | 159.1 → 130.8 | 44 → 31 | 1 | 8.0 | 259 |
| 1000 | Trang sự kiện | 473.9 → 91.2 | 792.4 → 103.9 | 16 → 16 | 12 | 10.9 | 331 |
| 1000 | Vé trong ví | 740.0 → 122.3 | 928.1 → 135.9 | 44 → 31 | 1 | 8.5 | 330 |

Hai đợt có 0 lỗi trong 120 request đo ở ba quy mô. Với 10 sự kiện, trang 2 rỗng. Tại 1.000 sự kiện, trang đối chứng cũng nhanh hơn dù số RPC giữ nguyên, cho thấy mức nhiễu do tải máy. Không quy toàn bộ chênh lệch độ trễ cho thay đổi mã. Gas baseline tại 41 sự kiện lần lượt là 351.302 (tạo), 221.517 (mua/mint), 123.848 (check-in) và 64.698 (rút). Chữ ký và dữ liệu giao dịch có thể làm thay đổi gas giữa các lượt.

## 8. Kết quả kiểm thử

| Nhóm | Baseline V3 | Mã cuối |
| --- | ---: | ---: |
| Contract | 32 | 32 |
| API | 31 | 35 |
| Frontend | 6 | 6 |
| Browser dev / production | 27 + 27 | 28 + 28 |
| Preflight / release | 2 + 5 | 2 + 6 |
| Tổng lượt ca đạt | 130 | **137** |

Bốn ca API mới kiểm tra receipt deployment, khôi phục có session, log mồ côi và hai giao dịch. Mỗi mode E2E thêm kiểm tra giao dịch cạnh tranh khi UI còn pending. Ca release mới kiểm tra lần chạy cuối thất bại.

[Kết quả theo lệnh](evidence/master-v3/verified-logs/commands.json) có UTC bắt đầu/kết thúc, exit code, thời lượng và SHA-256 của stdout/stderr. Mỗi mode trình duyệt được đếm riêng. Các lần chạy lại cùng test qua npm test, integration và rebuild ZIP không được cộng thành ca mới. Bản production web có 1.124.892 byte assets trước và sau (chưa nén HTTP). Test sử dụng mongod thật và EVM cô lập. Trình duyệt sử dụng EIP-1193 bridge.

## 9. Tương thích

Giữ ABI, bytecode nguồn Solidity, EIP-712, layout storage, Mongoose schemas/index và lockfile. Contract hiện có tiếp tục dùng được. Cấu hình deployment phải trỏ vào receipt deploy trực tiếp của chính contract. API danh sách giữ schema, thứ tự và total. Kiểm tra rollback và đối chiếu tệp ở [manifest thay đổi](evidence/master-v3/changes.json).

## 10. Giới hạn

Một API/indexer duy nhất cho mỗi DB/scope. Khi bị ngắt giữa batch, V3 ưu tiên dựng lại đúng dữ liệu hơn thời gian khởi động. Thời gian phục hồi lịch sử dài và HA chưa được đo. Không có hủy sự kiện on-chain hoặc hoàn tiền. Thiết bị di động thật, mất mạng tại cổng và môi trường TLS public chưa nghiệm thu. Local sử dụng confirmation depth 1. Sepolia cần ví chỉ dùng cho test, test ETH, RPC Sepolia, thư mục deploy riêng và cấu hình `CHAIN_ID=11155111` trước khi dùng `npm run deploy:sepolia`. Kiểm tra receipt, địa chỉ contract và số xác nhận, phục vụ web/API qua HTTPS với WEB_ORIGIN và PUBLIC_API_URL đúng host. Quy trình chạy local ở [hướng dẫn demo](DEMO_README.md).

## 11. Nghiệm thu thủ công

| Phạm vi | Trạng thái V3 |
| --- | --- |
| MetaMask thật 14 ca, camera vật lý 5 ca | NOT TESTED. 19 bản ghi PASS ngày 14/11 được giữ nguyên và kiểm tra hash. |
| Hai nhân viên, hai thiết bị độc lập, mobile thật, mất mạng ở cổng | NOT TESTED. Hướng dẫn và chỗ ghi receipt ở [checklist](MANUAL_ACCEPTANCE.md). |
| Sepolia / production public | NOT TESTED. Local isolated được xác minh riêng. |
| Audit toàn bộ dependency | FAIL theo ngưỡng HIGH. Audit dependency production exit 0. |

## 12. File thay đổi

[Danh sách trước và sau](evidence/master-v3/changes.json) ghi đường dẫn, lý do và SHA-256 của tệp sản phẩm, test, tooling và tài liệu. [Ledger](evidence/master-v3/latest.json) lập chỉ mục log mới. Bản sao và log trong thư mục kiểm chứng độc lập dùng để rollback và đối chiếu.

## 13. Phát hành

Ba ZIP tách demo, source và evidence. `NFTicket-verification.json` cạnh ZIP ghi hash archive thực, byte, manifest, CRC, kết quả tái cài/build từ thư mục mới và lệnh demo dùng deploy/seed bản giải nén. Giải nén SOURCE và EVIDENCE cùng thư mục nếu cần mở link log từ tài liệu. Hash archive nằm ngoài ZIP để mỗi giá trị nhận dạng chính xác nội dung đã kiểm tra. Đường dẫn release mới nhất ở `dist-submission/master-v3-latest.json`. Kết quả toàn vẹn archive và quyết định HOLD do advisory là hai tiêu chí độc lập.

## 14. Đánh giá đồ án (thang 10)

| Tiêu chí | Điểm | Căn cứ |
| --- | ---: | --- |
| Kiến trúc | 8,5 | Phân tách chain/metadata rõ, còn phụ thuộc một writer. |
| Smart Contract | 8,5 | Kiểm tra chữ ký, accounting, transfer và withdraw có regression. |
| Tích hợp blockchain | 8,5 | Receipt thật, reorg, scope deployment và event logs. |
| Backend | 8 | Cookie có scope, quyền được đọc trên chain, một số list vẫn O(N). |
| Frontend | 8 | Pending/reject, giữ focus khi polling, luồng check-in qua browser. |
| Bảo mật | 7 | Hồi quy quyền/chữ ký, còn HIGH ở toolchain. |
| Hiệu năng | 7,5 | Giảm RPC trang NFT, chưa có tải đồng thời production. |
| Ổn định | 8 | Hồi phục Mongo và cursor sau batch ghi dở, chưa kiểm thử HA. |
| Kiểm thử | 8,5 | EVM, DB, browser và clean install. Signoff người thật còn thiếu. |
| Bảo trì | 8 | Workspace dùng chung ABI và schema, một số bộ test tích hợp có thứ tự. |
| Tài liệu | 8,5 | Có hướng dẫn local, giới hạn và provenance từng lượt. |
| UML | 8 | 10 PUML/10 SVG/10 PNG. Sơ đồ sequence mua đã cập nhật. Bộ hiện tại gồm use case, activity, sequence và component. Model dữ liệu và triển khai có tài liệu riêng. |
| Triển khai | 7 | Demo local tự tái lập, chưa diễn tập Sepolia/HTTPS. |
| Bảo vệ đồ án | 8,5 | Có thể đối chiếu lời trình bày với receipt, nonce, projection và log. |

## 15. Câu hỏi bảo vệ

| Câu hỏi | Trả lời ngắn |
| --- | --- |
| Tại sao dùng chain và ERC-721? | Người kiểm soát có thể kiểm tra quyền sở hữu và lịch sử dùng vé độc lập từ RPC. ERC-721 phù hợp với tokenId riêng và trạng thái từng vé. ERC-1155 hữu ích cho hạng vé đồng nhất nhưng cần mô hình chi tiết để theo dõi mỗi lượt vào. |
| EIP-712, replay và nonce liên quan ra sao? | Chữ ký gắn cấu trúc, domain và deadline. Nonce thay đổi khi transfer, thu hồi hoặc check-in. QR còn hạn vẫn có thể bị chia sẻ. |
| Hai staff cùng bấm? | EVM tuần tự hóa hai giao dịch. Chỉ receipt thành công mới tiêu nonce, đặt used và phát log. Mongo upsert theo scope, hash và logIndex. |
| Reorg và outage khác nhau thế nào? | Reorg đổi chuỗi canonical. Indexer kiểm tra block hash/cursor rồi xây lại projection. Mất DB làm readiness xuống 503, driver reconnect và sync tiếp từ trạng thái lưu bền. |
| IPFS hoặc MongoDB hỏng? | URI nằm trên chain. Mất nội dung phía sau URI cần backup hoặc pin riêng. Ownership và used vẫn kiểm được trên chain. |
| Vì sao chưa refund? | Hệ thống cho organizer rút tiền. Refund cần nguồn thanh khoản, escrow và quy tắc người nhận sau chuyển nhượng hoặc sử dụng. |
| Gas và khả năng mở rộng? | Gas thật lấy từ receipt. Benchmark RPC là độ trễ loopback tại quy mô đã đo. Phải đo riêng tổng lưu lượng đồng thời, độ sâu xác nhận và phí thực trên mạng đích. |
| Ranh giới bảo mật? | Contract tự xác minh, UI đợi receipt. Ví bị lộ, QR đang còn hạn bị chia sẻ, dependency công cụ, RPC/metadata ngừng hoạt động vẫn là rủi ro. |

