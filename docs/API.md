# REST API

V6.1 trả HTTP 429 cho `POST /api/checkin/verify` khi vượt 600 yêu cầu/phút từ một mạng hoặc 60 yêu cầu/phút từ một ví đã xác thực. Hai phiên của cùng một ví dùng chung ngân sách. Quyền Staff và tính hợp lệ của QR vẫn được xác minh trên chain. [Giới hạn theo endpoint](performance/CAPACITY_ANALYSIS.md)

## Tài chính V2

`GET /api/events/:id/financials` trả lifecycle, gross, escrow, refundLiability, refunded, withdrawable, withdrawn và điều kiện quyết toán/hủy. Các giá trị ETH ở dạng chuỗi wei. `GET /api/tickets/:tokenId/refund` yêu cầu session và trả quyền claim theo chủ NFT trên chain. `GET /api/tickets/refunds/history` phân trang refund đã xác nhận theo scope và ví trong session.

`POST /api/transactions/financial/verify` nhận `transactionHash`, `action` và `eventId` hoặc `tokenId`. API kiểm sender, contract, block canonical, confirmations và event log. Ví tự gửi giao dịch hủy, hoàn, quyết toán và rút. Trên V1, các API tài chính V2 trả `CONTRACT_VERSION_UNSUPPORTED`.

V4 bổ sung `GET /api/live` trả 200 khi tiến trình Express nhận được request. `GET /api/health` kiểm tra MongoDB, deployment và lỗi sync gần nhất. Khi ngừng nhận việc, request mới trên kết nối còn mở nhận 503 `SERVICE_DRAINING`. Lịch sử và thống kê chờ sync trước khi trả kết quả. Xem [ma trận phụ thuộc](MASTER_V4_FINAL_REPORT.md).

V3 kiểm tra cả lệnh MongoDB ping khi gọi GET /api/health. Khi Mongo hoặc indexer đang phục hồi, readiness có thể trả 503. Chỉ retry tác vụ đọc sau khi readiness thành công. Trang NFT theo ví lấy tokenURI từ metadataURI của sự kiện đọc trên chain.

Base local: `http://localhost:4000/api`. JSON. Số ETH là chuỗi wei; ID là chuỗi số; ngày giờ sự kiện là Unix giây. API lỗi có dạng:

```json
{ "error": { "code": "TICKET_USED", "message": "Vé đã được sử dụng." } }
```

HTTP 400 validation/domain/JSON, 401 chưa đăng nhập/hết phiên, 403 thiếu quyền/origin, 404 tài nguyên, 409 xung đột trạng thái hoặc chain từ chối, 429 rate limit, 503 dịch vụ không sẵn sàng. Không trả stack trace.

## Xác thực

1. `POST /auth/nonce` body `{ "address": "0x..." }` → `{nonce,message,expiresAt}`. Nonce ngẫu nhiên 32 byte, hiệu lực 5 phút, gắn scope deployment.
2. Ký nguyên văn `message` bằng ví (`signMessage`); không ký private key hoặc giao dịch chuyển tiền.
3. `POST /auth/verify` body `{address,nonce,signature}` → `{address,organizer,admin}` và cookie `nfticket_session` HttpOnly/SameSite Strict, 2 giờ.
4. `GET /auth/me` (session) đọc lại role on-chain. `POST /auth/logout` thu hồi session, xóa cookie.

Ví dụ frontend:

```ts
const challenge = await post('/auth/nonce', { address });
const signature = await signer.signMessage(challenge.message);
await post('/auth/verify', { address, nonce: challenge.nonce, signature });
```

`fetch` cần `credentials: 'include'`. CORS cho đúng `WEB_ORIGIN`. Trình duyệt chạy từ `http://localhost:5173` theo cấu hình mẫu. Request thay đổi dữ liệu có Origin khác bị từ chối. API script không phải trình duyệt vẫn cần chữ ký/phiên hợp lệ. Xác thực đăng nhập hiện chỉ EOA; contract/API verify QR có thêm ERC-1271.

## Endpoints

| Method / path | Quyền | Hành vi |
| --- | --- | --- |
| GET /health | Public | Mongo, deployment chain và indexer readiness |
| GET /config | Public | Chain, contract, confirmations, proofTtl; không lộ RPC secret |
| GET /events | Public | Danh sách trạng thái chain + metadata, phân trang |
| GET /events/:id | Public | Chi tiết, supply/sold/revenue từ chain |
| POST /events | Organizer session | Tạo metadata draft, chưa tạo event trên chain |
| POST /events/drafts/:metadataId/publish | Chủ draft session | Kiểm tra receipt EventCreated và liên kết metadata |
| PUT /events/:id | Organizer của event | Chỉ sửa name/description/location/image/category |
| GET /metadata/events/:metadataId | Public | Metadata ERC-721 cho tokenURI |
| GET /tickets/owner/:address | Public | ERC721Enumerable owner list trên chain |
| GET /tickets/:tokenId | Public | Owner, used, nonce, event và tokenURI |
| POST /checkin/verify | Staff/organizer event session | Kiểm tra proof; không gửi giao dịch/check-in thay staff |
| GET /checkin/history?eventId=... | Staff/organizer event | Audit API và log check-in confirmed |
| GET /statistics/events/:id | Organizer của event | Sold/remaining/revenue/withdrawable, confirmed check-in và 50 giao dịch gần nhất |
| GET /statistics/overview | Session | Tổng các event do ví đang đăng nhập tổ chức, 25 giao dịch gần nhất |
| POST /sync | Session | Chạy indexer confirmed idempotent; không nhận trạng thái thành công từ client |

Các thao tác mua vé, cấp staff, pause/resume và rút tiền gửi **trực tiếp từ ví tới contract**, không có API nhận private key hoặc API mint/check-in mô phỏng.

## Danh sách / lọc

`page` bắt đầu 1, `limit` 1–50 (mặc định 12). `/events` nhận `search` (tối đa 120 ký tự), `category`, `status` = open/upcoming/closed/paused/soldout. `managed=true` hoặc `staff=true` yêu cầu session, xác định ví từ cookie chứ không lấy ví quản trị do client tự khai.

```http
GET /api/events?status=open&category=C%C3%B4ng%20ngh%E1%BB%87&page=1&limit=9
```

Kết quả `{items,total,page,limit}`. Ticket owner và history có cùng cấu trúc phân trang. V2: danh sách không có managed/staff/search/status/category đọc eventCount và đúng dải ID giảm dần của trang, với một clock dùng chung. Khi có bất kỳ bộ lọc nào, vẫn đọc chain theo lô rồi lọc trước phân trang để không bỏ sót quyền hoặc metadata. Danh sách vé owner đọc owner/nonce từng NFT và chỉ dùng chung event view trong chính request; không cache qua request.

## Metadata draft và publish

```json
{
  "name": "EPU Web3 Summit",
  "description": "Cộng đồng xây dựng ứng dụng Blockchain tại EPU.",
  "location": "Hội trường A",
  "image": "/images/tech.svg",
  "category": "Công nghệ"
}
```

POST trả `{metadataId,metadataURI}`. Organizer dùng URI gọi `createEvent` qua MetaMask, đợi receipt rồi POST publish với `{ "transactionHash": "0x..." }`. API kiểm tra receipt status=1, số confirmations, đúng hợp đồng, đúng metadataURI và organizer. Nếu web tắt giữa chừng, indexer có thể liên kết draft từ EventCreated.

Image chấp nhận đường dẫn `/images/` hoặc URL HTTP(S), không có upload hoặc fetch nội dung URL ở server. Metadata mô tả là plain text; frontend render bằng React, không dùng HTML thô.

## QR verify

```json
{
  "eventId": "1",
  "proof": {
    "version": 1,
    "chainId": 31337,
    "contract": "0x0000000000000000000000000000000000000001",
    "tokenId": "1",
    "eventId": "1",
    "nonce": "0",
    "deadline": 1900000000,
    "signature": "0x..."
  }
}
```

Địa chỉ/thời hạn/chữ ký trong ví dụ là cấu trúc minh họa, không phải proof hợp lệ. Khi đúng, trả `{valid:true,ticket,message}`. Staff vẫn phải gọi `checkInWithProof` và đợi receipt. API không chấp nhận trường `used=true` từ client.

Mã lỗi nghiệp vụ: WRONG_DOMAIN, WRONG_EVENT, TICKET_NOT_FOUND, TICKET_USED, QR_EXPIRED, QR_TTL, STALE_NONCE, INVALID_SIGNATURE, CHECKIN_CLOSED, UNAUTHORIZED_STAFF. Signature không được ghi vào audit log.

## Bảo vệ request

Helmet, CORS cụ thể, kiểm tra Origin, giới hạn JSON 24 KB, rate limit chung 300 request/phút/IP, auth 40 request/10 phút/IP, Zod strict payload. Session chỉ là bằng chứng ví đã ký đăng nhập; API kiểm tra quyền chain hiện tại khi gọi nghiệp vụ nhạy cảm.
