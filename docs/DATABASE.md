# MongoDB và nguồn dữ liệu

V6.1 gom truy vấn metadata trang danh sách bằng các ID đã chọn; chỉ mục `{scope, eventId}` hiện hữu phục vụ lượt đọc. Snapshot RPC dùng chung trong thời gian đọc, còn metadata được tải theo từng yêu cầu. MongoDB schema và quy tắc scope giữ nguyên. [Kết quả benchmark](evidence/master-v6.1/api-candidate.json)

V6 lưu refund trong `transactionlogs` theo `(scope, transactionHash, logIndex)`. Partial index theo scope, type, owner và block phục vụ truy vấn lịch sử hoàn. Số tiền và quyền hoàn do hợp đồng quyết định. [Phục hồi MongoDB](operations/RESTORE_RUNBOOK.md).

V3 kiểm tra log đã ghi vượt quá cursor khi indexer khởi động hoặc thử lại sau lỗi. Nếu phát hiện ghi dở, indexer vô hiệu hóa cursor trước, bỏ liên kết event của projection, giữ nội dung draft và dựng lại từ block triển khai. Mất RPC hoặc Mongo giữa hai lần kiểm tra readiness vẫn có thể gây lỗi ở request kế tiếp.

MongoDB không quyết định NFT thuộc ai, vé có tồn tại, vé đã dùng, số vé bán hoặc quyền organizer/staff. Các giá trị này được đọc từ contract. Database giữ metadata, xác thực và projection của log Blockchain.

| Collection (Mongoose) | Trường chính | Index / mục đích |
| --- | --- | --- |
| events | metadataId, scope, eventId?, organizer, metadataURI, name, description, location, image, category, createdTx | metadataId unique; scope/eventId unique khi eventId tồn tại; organizer/scope index |
| users | address, lastLogin | address lowercase unique |
| authnonces | nonce, address, scope, message, expiresAt | nonce unique; TTL expiresAt; consume bằng findOneAndDelete |
| sessions | tokenHash, address, scope, expiresAt | tokenHash unique; TTL; cookie chỉ chứa token ngẫu nhiên, DB chỉ lưu SHA-256 |
| transactionlogs | scope, transactionHash, logIndex, blockNumber, blockHash, type, eventId?, tokenId?, buyer?, quantity?, totalPaid?, payload | unique scope/tx/log; chỉ ingest log confirmed |
| checkinlogs | scope, eventId, tokenId, staff, result, transactionHash?, logIndex?, blockNumber? | unique scope/tx/log khi có tx; verified/rejected không phải confirmed |
| synccursors | scope, blockNumber, blockHash | scope unique; checkpoint đồng bộ |

Các collection dùng timestamps khi phù hợp. `events.eventId` và tokenId là chuỗi thập phân để không mất độ chính xác của uint256 trong JSON. ETH lưu **wei dạng chuỗi**, không dùng floating point. Thời gian chain dùng Unix giây; Mongo TTL/timestamps dùng Date UTC.

## Scope deployment

```text
scope = chainId + ":" + lower(contractAddress) + ":" + deploymentBlockHash
```

Mọi metadata draft, session và projection gắn deployment. Reset local chain rồi deploy lại không khiến dữ liệu chain cũ bị hiểu là dữ liệu mới. Nonce đăng nhập cũng gắn scope; không sử dụng challenge của hợp đồng trước để đăng nhập sau redeploy.

## Vòng đời dữ liệu

1. Tạo draft có metadataId UUID và metadataURI. Draft chưa có eventId không nằm trong danh sách sự kiện chain.
2. EventCreated đã xác nhận liên kết draft cùng scope, metadataURI và organizer; publish endpoint kiểm tra receipt rồi đồng bộ.
3. TicketPurchased, TicketCheckedIn và RevenueWithdrawn tạo projection idempotent.
4. Xác minh QR tạo audit record không lưu signature hoặc toàn bộ QR. Chỉ log TicketCheckedIn từ chain có `result=confirmed`.
5. Reorg được phát hiện sẽ bỏ projection confirmed và xây lại từ deploy block. Audit kiểm tra API vẫn còn, vì đó là thao tác người dùng thực tế đã gửi.

TTL chỉ dọn dữ liệu nền, không được dùng để kiểm tra hết hạn: API luôn thêm điều kiện `expiresAt > now`. Hai yêu cầu dùng cùng nonce cùng lúc chỉ một yêu cầu xóa được bản ghi.

Mongoose tắt buffering và auto-create/auto-index trước khi kết nối. `initModels()` tạo/kiểm tra đúng các collection/index đã có sau `connect()`, không đổi trường hoặc xóa dữ liệu. API trả 503 khi DB mất kết nối thay vì treo query; driver tiếp tục tự kết nối lại. Regression test đã dừng và khởi động lại một MongoDB test riêng, đối chiếu số bản ghi trước/sau phục hồi.

## Khởi động và kiểm thử

Docker Compose gắn named volume `mongo-data`. Cách `npm run mongo` dùng mongod thật và thư mục `.local/mongo`; chỉ phục vụ development local, không bật auth. Không công khai cổng này ra mạng.

Bộ test API và browser dùng MongoMemoryServer để khởi chạy **binary MongoDB thực** trên cổng riêng với database tạm. Không thay Mongoose bằng mock và không xóa database demo. Chỉ đóng instance được test sở hữu sau khi hoàn tất.

## Phạm vi V2

Schema/index không đổi. Unfiltered event page chỉ truy vấn metadata của trang; owner page gom eventId trùng trong request. Indexer có khóa trong tiến trình, unique log identity, checkpoint/reorg rebuild và retry ở tick sau; không có distributed lock. Chỉ vận hành một writer cho một scope/database. Mất RPC/Mongo, restart và reorg được kiểm chứng trên fixture thật trong API regression; không reset dữ liệu gốc.
