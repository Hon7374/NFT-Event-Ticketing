# Câu hỏi phản biện NFTicket

## V5.1 · QR ảnh và camera

- **Vì sao tải PNG?** Hai máy có thể chuyển proof mà không cần đưa màn hình vào camera.
- **File tồn tại bao lâu?** File lưu trên đĩa tới khi xóa, nhưng hiệu lực do deadline và tình trạng token trên chain quyết định.
- **Vì sao 90 giây?** Cửa sổ ngắn giới hạn thời gian dùng lại một ảnh bị chụp trong khi vẫn đủ thời gian trình vé. Đây là lựa chọn của ứng dụng.
- **Giải mã ở đâu?** Trình duyệt đọc ảnh, giới hạn kích thước và giải mã QR trước khi đưa payload vào form.
- **Backend lưu ảnh không?** Endpoint nhận proof và eventId. Lịch sử xác minh lưu kết quả liên quan, không nhận file ảnh.
- **Sửa pixel hoặc JSON thì sao?** Một ảnh hỏng có thể không đọc được; sửa dữ liệu đã ký khiến chữ ký hoặc ràng buộc nghiệp vụ không còn hợp lệ.
- **Chia sẻ ảnh trước deadline?** Người cầm ảnh có thể trình trước chủ vé. Chữ ký không nhận diện người đứng ở cổng.
- **Hai Staff cùng nhập ảnh?** Hai preflight có thể hợp lệ. Contract xét lại quyền, nonce và used khi thực thi từng giao dịch.
- **Decode có tiêu vé không?** Chỉ điền form. Staff phải xác minh rồi ký giao dịch; receipt thành công mới xác nhận check-in.
- **Dữ liệu nào được ký?** Token ID, event ID, nonce, deadline trong domain gồm chainId và verifying contract.
- **Khi nonce đổi?** Proof cũ không thể sử dụng dù countdown còn thời gian.
- **Chuyển NFT sau khi tải?** Người sở hữu và nonce đã đổi; QR cũ bị từ chối.
- **Hết hạn sau preflight?** Kiểm trước khi gửi và điều kiện contract lúc mine vẫn có thể từ chối giao dịch.
- **Chuyển camera sang ảnh?** Cleanup dừng các track đã có, callback bị vô hiệu khi unmount; quyền được cấp muộn cũng giải phóng stream.
- **Làm sao bỏ kết quả xác minh cũ?** invalidate cập nhật generation và bỏ proof đã verify ngay khi thay nguồn hoặc đổi sự kiện.
- **Vì sao xét pixel?** Dung lượng file nén không phản ánh bộ nhớ raster; đọc header và giới hạn cả kích thước thực tế.
- **Nếu có hai QR trong ảnh?** Không cam kết chọn mã nào; chỉ xuất trình một QR và đối chiếu token trước xác nhận.
- **Camera mô phỏng chứng minh gì?** Kiểm được vòng đời callback và giải phóng track trong trình duyệt. Đèn, focus và driver máy thật cần ca thủ công.
- **Contract có phải nâng cấp?** Không. Payload do ba nguồn nhập đi qua cùng API và checkInWithProof.
- **Rủi ro nào còn lại?** Ảnh có thể chia sẻ trong hạn, có dev dependency HIGH và chưa nghiệm thu đầy đủ trên thiết bị thật.


## Quyền sở hữu và thanh toán

### 1. Vì sao dùng blockchain cho vé?

Người mua có thể tự đọc chủ vé và trạng thái đã dùng tại địa chỉ hợp đồng.

getTicketStatus trả eventId, owner, used và nonce. Đối chiếu với receipt và log từ đúng deployment. Chain không nhận diện người cầm điện thoại. Câu hỏi tiếp theo: Ai có thể xuất trình bản chụp QR?

[Mã để bắt đầu](../../packages/contracts/contracts/EventTicketNFT.sol) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 2. Vì sao ERC-721?

Hai vé cùng hạng vẫn có lịch sử và vòng đời riêng nhờ tokenId.

buyTicket cấp tokenId riêng, _safeMint phát Transfer cho từng vé. Mỗi token liên kết với một sự kiện. Giá trị thị trường không phải mục tiêu. Câu hỏi tiếp theo: Tại sao không gộp vé theo hạng?

[Mã để bắt đầu](../../packages/contracts/contracts/EventTicketNFT.sol) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 3. Khi nào mua vé bị từ chối?

Giao dịch phải nằm trong thời gian bán, đủ số lượng và đúng số tiền.

buyTicket so sánh block.timestamp, active, sold, maxSupply, MAX_BATCH và msg.value trước khi mint. Thời điểm duyệt trong ví có thể khác thời điểm vào block. Câu hỏi tiếp theo: Lần mua cuối tranh nhau thế nào?

[Mã để bắt đầu](../../packages/contracts/contracts/EventTicketNFT.sol) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 4. Hai người mua vé cuối có bán vượt không?

Hợp đồng kiểm tra lượng còn lại khi từng giao dịch thực thi.

Giao dịch được thực thi trước cập nhật sold. Giao dịch đến sau đọc trạng thái mới và revert nếu vượt. Không có cơ chế giữ chỗ trong lúc pending. Câu hỏi tiếp theo: Giao diện dự đoán còn vé tin đến đâu?

[Mã để bắt đầu](../../packages/contracts/contracts/EventTicketNFT.sol) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 5. Số tiền được theo dõi theo ai?

Hợp đồng theo dõi revenue và withdrawable theo sự kiện.

buyTicket tăng hai trường. withdrawEventRevenue thực hiện rút theo quyền của organizer. Số dư ví ròng còn chịu phí gas. Câu hỏi tiếp theo: Vì sao rút xong revenue không về 0?

[Mã để bắt đầu](../../packages/contracts/contracts/EventTicketNFT.sol) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 6. Reentrancy liên quan ở đâu?

Mint an toàn cho receiver và rút ETH đều có thể gọi mã bên ngoài.

Đường mua và rút dùng nonReentrant, kiểm tra trạng thái và cập nhật sổ trước tương tác. Không thay thế kiểm toán độc lập toàn bộ contract. Câu hỏi tiếp theo: Nếu receiver từ chối ETH thì sao?

[Mã để bắt đầu](../../packages/contracts/contracts/EventTicketNFT.sol) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 7. Ai được cấp staff?

Organizer quản lý danh sách nhân viên theo từng sự kiện.

setCheckinStaff và checkinRole ràng buộc role với eventId. checkInWithProof kiểm tra quyền của msg.sender. Staff có quyền tại một event không đồng nghĩa ở tất cả event. Câu hỏi tiếp theo: Thu hồi sau preflight có tác dụng không?

[Mã để bắt đầu](../../packages/contracts/contracts/EventTicketNFT.sol) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 8. Hướng nào cho refund?

Một cơ chế hoàn vé cần quy tắc trả cho ai sau chuyển nhượng hoặc đã vào cổng.

Doanh thu hiện có thể rút theo event. Không có reserve tách riêng cho tiền hoàn. Refund chưa triển khai. Câu hỏi tiếp theo: Cần giữ tiền ở đâu trước khi refund?

[Mã để bắt đầu](../../packages/contracts/contracts/EventTicketNFT.sol) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 9. Metadata có ở trên chain không?

Token tham chiếu metadataURI của event, phần mô tả phục vụ qua API.

tokenURI lần về event của token rồi trả URI. Ownership và used vẫn đọc được trên chain khi metadata vắng. Tính sẵn có của ảnh phụ thuộc host. Câu hỏi tiếp theo: Nếu domain metadata thay đổi thì sao?

[Mã để bắt đầu](../../packages/contracts/contracts/EventTicketNFT.sol) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

## Proof và cổng vào

### 10. Vì sao dùng EIP-712?

Ví ký dữ liệu có cấu trúc gắn với deployment và hành động vào cổng.

Contract dựng digest trong domain của mình rồi xác minh đối với owner hiện hành. Chữ ký không bảo đảm người quét là chủ. Câu hỏi tiếp theo: Domain khác chain thì sao?

[Mã để bắt đầu](../../packages/contracts/contracts/EventTicketNFT.sol) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 11. Nonce của vé và nonce giao dịch khác nhau thế nào?

Một số thuộc quyền dùng proof của token, số kia sắp thứ tự giao dịch của ví.

getTicketStatus cho nonce của vé. Khi chuyển, invalidate hoặc check-in, proof cũ không còn khớp. Cùng một ví có thể giữ nhiều vé với nonce độc lập. Câu hỏi tiếp theo: Nonce nào thay sau Speed Up?

[Mã để bắt đầu](../../packages/contracts/contracts/EventTicketNFT.sol) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 12. Deadline được xét khi nào?

Hợp đồng so với thời gian block lúc thực thi.

checkInWithProof kiểm cả deadline quá khứ và giới hạn TTL. Preflight sớm hơn có thể thành công. Thiết bị hiển thị đếm ngược theo đồng hồ riêng. Câu hỏi tiếp theo: Vì sao xác minh xong vẫn revert?

[Mã để bắt đầu](../../packages/contracts/contracts/EventTicketNFT.sol) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 13. QR bị chụp có vào được không?

Một ảnh còn hạn có thể được người khác xuất trình trước chủ vé.

Proof giữ chữ ký hợp lệ, nonce chưa tiêu và cùng token. Sau lần sử dụng thành công, used chặn lần sau. Không chứng minh danh tính ngoài đời. Câu hỏi tiếp theo: Chủ vé hủy proof trước hạn thế nào?

[Mã để bắt đầu](../../packages/contracts/contracts/EventTicketNFT.sol) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 14. Hai staff cùng verify thì sao?

Cả hai có thể đọc cùng trạng thái hợp lệ trước khi một giao dịch được xử lý.

checkInWithProof kiểm lại used, nonce và quyền trên chain. Chỉ một giao dịch tiêu vé và phát TicketCheckedIn. Độ trễ giữa hai máy ảnh hưởng bên thắng. Câu hỏi tiếp theo: Bên thua có receipt không?

[Mã để bắt đầu](../../packages/contracts/contracts/EventTicketNFT.sol) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 15. Chuyển NFT ảnh hưởng QR thế nào?

Quyền sở hữu và nonce của token phải phù hợp lúc gửi.

_update thay đổi trạng thái liên quan đến proof. Ký trước khi chuyển không dùng được sau chuyển. Ảnh QR vẫn hiển thị trên màn hình cũ. Câu hỏi tiếp theo: Vé quay lại chủ cũ có dùng QR trước đó không?

[Mã để bắt đầu](../../packages/contracts/contracts/EventTicketNFT.sol) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 16. Chữ ký ví hợp đồng được xử lý ra sao?

Xác minh có đường dành cho ví hợp đồng theo chuẩn kiểm tra chữ ký.

ChainService hỗ trợ isValidSignature và contract kiểm chữ ký với owner hiện hành. Phụ thuộc cách ví hợp đồng triển khai chuẩn. Câu hỏi tiếp theo: Login HTTP có cùng phạm vi hỗ trợ không?

[Mã để bắt đầu](../../packages/contracts/contracts/EventTicketNFT.sol) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 17. Ai trả gas tạo QR?

Ký typed data không tạo giao dịch. Staff trả gas khi gửi check-in.

Checkin xác minh proof trước, sau đó mới gọi hàm contract bằng signer của staff. Có chữ ký chưa có nghĩa là đã vào cổng. Câu hỏi tiếp theo: Bằng chứng cuối là gì?

[Mã để bắt đầu](../../packages/contracts/contracts/EventTicketNFT.sol) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

## API, dữ liệu và đăng nhập

### 18. Kết nối MetaMask có đủ quyền API?

Địa chỉ do trình duyệt cung cấp cần được xác thực bằng challenge trước khi dùng session.

authController tạo message chứa origin, ví, chain, contract, nonce và hạn dùng. verifyMessage đối chiếu signer. Wallet authentication không thay thế quyền theo event. Câu hỏi tiếp theo: Actor thay ví có dùng lại session không?

[Mã để bắt đầu](../../apps/api/src/controllers/auth.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 19. Hai request cùng tiêu login nonce?

Chỉ một request xóa được nonce hợp lệ theo thao tác nguyên tử.

Sau xác minh chữ ký, findOneAndDelete kiểm expiresAt lần nữa. Request còn lại không tạo session. TTL index có thể dọn trễ, endpoint vẫn phải kiểm hạn. Câu hỏi tiếp theo: Tại sao chỉ dùng TTL chưa đủ?

[Mã để bắt đầu](../../apps/api/src/controllers/auth.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 20. Session được lưu thế nào?

Browser giữ cookie HttpOnly còn DB giữ digest của token.

Đọc authController.verify/logout và middlewares/auth.ts. Cookie giới hạn /api, sameSite strict và secure trong production. Cần TLS và host cấu hình đúng. Câu hỏi tiếp theo: Điều gì xảy ra khi logout?

[Mã để bắt đầu](../../apps/api/src/controllers/auth.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 21. Tạo event đi qua những bước nào?

API tạo metadata draft, organizer ký createEvent, API publish dựa trên giao dịch đã xác nhận.

controllers/events.ts liên kết draft theo organizer, metadataURI và receipt thật, cho phép phục hồi nếu bước giữa gián đoạn. Dữ liệu nháp tồn tại ngoài chain. Câu hỏi tiếp theo: Restart có xóa bản nháp không?

[Mã để bắt đầu](../../apps/api/src/controllers/auth.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 22. Vì sao không tin dữ liệu staff gửi?

Máy khách có thể tự gọi API bằng địa chỉ và tokenId bất kỳ.

controllers/checkin.ts kiểm session và gọi ChainService để đối chiếu proof với trạng thái hiện tại trước khi báo preflight. Preflight không khóa vé. Câu hỏi tiếp theo: Nếu quyền thay đổi ngay sau đó?

[Mã để bắt đầu](../../apps/api/src/controllers/auth.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 23. Vì sao scope quan trọng?

Hai local chain có thể có cùng chainId và địa chỉ deploy.

services/chain.ts và models/index.ts ràng buộc dữ liệu projection vào deployment. So cả hash genesis và block triển khai. Chỉ xem địa chỉ contract chưa đủ phân biệt chain reset. Câu hỏi tiếp theo: Cách phát hiện nhầm RPC?

[Mã để bắt đầu](../../apps/api/src/controllers/auth.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 24. Liveness và readiness khác nhau gì?

Một process còn trả lời chưa chắc sẵn sàng bán vé hoặc xác minh.

server.ts và app.ts công bố health dựa trên phụ thuộc; Mongo mất kết nối khiến readiness trả 503. Một lần health tốt chỉ phản ánh một thời điểm. Câu hỏi tiếp theo: Load balancer nên đọc endpoint nào?

[Mã để bắt đầu](../../apps/api/src/controllers/auth.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 25. Nếu metadata mất thì sao?

Chain giữ lại token và lịch sử, metadata gốc cần backup riêng.

EventModel giữ name, description, location và URI. Replay log có thể liên kết lại draft đã lưu. Log không tái tạo nội dung mô tả bị xóa vật lý. Câu hỏi tiếp theo: Phục hồi DB cần loại backup nào?

[Mã để bắt đầu](../../apps/api/src/controllers/auth.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

## Đồng bộ và lifecycle

### 26. Khóa định danh một log là gì?

Một giao dịch có thể phát nhiều log nên cần cả logIndex.

Indexer.upsert theo scope, transactionHash, logIndex. Khóa unique tương ứng trong models/index.ts. Reorg có thể đổi block chứa log. Câu hỏi tiếp theo: So sánh thêm blockHash khi nào?

[Mã để bắt đầu](../../apps/api/src/services/indexer.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/process-results.json)

### 27. Cursor lưu gì?

Indexer nhớ blockNumber và blockHash cuối cùng đã commit trong deployment.

Đọc cursor, so hash với block canonical, xử lý log một batch rồi mới ghi cursor. Cursor lưu theo block, không phải một transaction. Câu hỏi tiếp theo: Crash trước khi ghi cursor thì sao?

[Mã để bắt đầu](../../apps/api/src/services/indexer.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/process-results.json)

### 28. Làm sao phát hiện ghi dở?

Khi phục hồi, so transaction vượt cursor và projection liên kết khi không còn cursor.

Indexer.run có checkUncommitted, phát hiện orphan projection và xây lại trong scope. Không cung cấp giao dịch phân tán giữa EVM và Mongo. Câu hỏi tiếp theo: Metadata người dùng được bảo vệ thế nào?

[Mã để bắt đầu](../../apps/api/src/services/indexer.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/process-results.json)

### 29. Reorg giữa một batch?

Indexer đọc hash ranh giới trước và sau khi xử lý và kiểm prefix.

Nếu boundary thay đổi, clearProjections bỏ trạng thái dẫn xuất rồi chu kỳ sau đọc lại chain. Reorg sâu có thể cần đọc lại nhiều block. Câu hỏi tiếp theo: Giá trị confirmations đổi độ trễ thế nào?

[Mã để bắt đầu](../../apps/api/src/services/indexer.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/process-results.json)

### 30. Hai request sync đồng thời?

Một instance dùng chung pending Promise, nhờ đó chỉ một vòng sync chạy.

Indexer.sync trả lại promise đang chạy, finally giải phóng chốt. stop đợi promise hiện tại. Đây là single-writer trong một process. Câu hỏi tiếp theo: Khởi chạy nhiều replica cần điều kiện gì?

[Mã để bắt đầu](../../apps/api/src/services/indexer.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/process-results.json)

### 31. Shutdown theo thứ tự nào?

Dừng nhận HTTP, đợi công việc, rồi đóng indexer, Mongo và provider.

shutdown.ts giữ một promise cho nhiều tín hiệu, reap kết nối idle và áp deadline nếu bị treo. Harness Windows gọi listener bằng IPC. Câu hỏi tiếp theo: Tín hiệu POSIX kernel đã thử chưa?

[Mã để bắt đầu](../../apps/api/src/services/indexer.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/process-results.json)

### 32. Nếu RPC chờ quá lâu?

Request có thể bị ngắt và process thoát lỗi theo deadline.

Harness trì hoãn /api/config, đo exit và mở lại API để so projections. Đường drain bình thường trả 200. Số đo gồm restart nếu đọc trường restartAndDrainMs. Câu hỏi tiếp theo: Thời gian shutdown riêng lấy ở đâu?

[Mã để bắt đầu](../../apps/api/src/services/indexer.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/process-results.json)

### 33. Tại sao lưu mã thoát và snapshot?

Để phân biệt thoát sạch với bị deadline và kiểm dữ liệu sau khởi động lại.

Observer so bộ tuple, cursor, scope và metadata của 3 sự kiện trong bốn snapshot. Fixture này không đại diện cho mọi loại dữ liệu ngoài fixture. Câu hỏi tiếp theo: Log nào chứng minh phép so?

[Mã để bắt đầu](../../apps/api/src/services/indexer.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/process-results.json)

### 34. Mongo mất kết nối có mất NFT không?

Chain vẫn giữ ownership. Các API phụ thuộc Mongo có thể tạm không phục vụ.

Harness dừng mongod thật, kiểm readiness 503 rồi khởi động lại DB và API, so lịch sử. Không mô phỏng hỏng vật lý ổ đĩa. Câu hỏi tiếp theo: Bao lâu mới sẵn sàng sau outage?

[Mã để bắt đầu](../../apps/api/src/services/indexer.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/process-results.json)

## Giao diện, tải và chứng cứ

### 35. Khi nào UI được thông báo thành công?

Cần receipt status=1 ở đúng phiên hiện tại.

useTransaction.run lưu hash pending và chờ đủ số confirmation đã cấu hình. Có hash chưa biết thành bại. Câu hỏi tiếp theo: Nếu receipt status=0 thì sao?

[Mã để bắt đầu](../../apps/web/src/hooks/useTransaction.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 36. Vì sao lưu startBlock trước khi gửi?

Để tìm được giao dịch thay thế có cùng nonce kể cả lúc giao dịch gốc chưa lấy được receipt.

replaceableTransaction(startBlock).wait xử lý TRANSACTION_REPLACED, dùng receipt của bản thay hợp lệ. Cancel không phải là trả tiền mua vé. Câu hỏi tiếp theo: Cần hiển thị hash nào?

[Mã để bắt đầu](../../apps/web/src/hooks/useTransaction.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 37. Đổi ví lúc pending thì sao?

Kết quả của thế hệ ví cũ không được cập nhật thành công vào phiên mới.

Hook kiểm generation trước và sau wait, refresh khi cần. Wallet theo dõi account và chain. Giao dịch đã broadcast có thể vẫn được mine. Câu hỏi tiếp theo: Nên kiểm lại ở chain nào?

[Mã để bắt đầu](../../apps/web/src/hooks/useTransaction.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 38. Nhấn tạo QR liên tiếp?

Giao diện khóa luồng ký và kiểm trạng thái vé khi người dùng tương tác.

MyTickets.tsx giữ trạng thái yêu cầu ký. Kiểm bằng browser test và đối chiếu payload dùng đúng vé. Bridge kiểm logic, popup thiết bị thật cần lượt riêng. Câu hỏi tiếp theo: Nếu người dùng Reject có thể thử lại không?

[Mã để bắt đầu](../../apps/web/src/hooks/useTransaction.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 39. Staff thua cuộc đua cần thấy gì?

Lỗi hoặc bị từ chối, màn hình sẵn sàng cho vé tiếp theo.

Checkin.tsx kết hợp preflight, hook transaction và lịch sử. Browser E2E thử cả hai thứ tự thắng thua. Một giao dịch bị ví chặn có thể không có hash. Câu hỏi tiếp theo: Xem lịch sử nào để biết ai thắng?

[Mã để bắt đầu](../../apps/web/src/hooks/useTransaction.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 40. Phân biệt 1.000 event và người dùng?

Fixture có 1.000 sự kiện để đo chi phí truy vấn trên dữ liệu lớn hơn.

scripts/benchmark.ts tách count, concurrency, samples và rounds. Số request đồng thời không mặc định là số người. Không có SLA production. Câu hỏi tiếp theo: Vì sao phải công bố workload chậm hơn?

[Mã để bắt đầu](../../apps/web/src/hooks/useTransaction.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 41. Vì sao batching chưa làm search thành O(1)?

Batch giảm lượt hỏi Mongo nhưng lọc event vẫn phải duyệt ứng viên.

EventService phối hợp đọc chain và metadata. So số RPC, query, latency và throughput theo cùng workload. Giảm số query không bảo đảm giảm p95. Câu hỏi tiếp theo: Khi nào cần search index riêng?

[Mã để bắt đầu](../../apps/web/src/hooks/useTransaction.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 42. Khi nào đọc p99?

Ở fixture có đủ mẫu để ước lượng phần đuôi.

Bảng benchmark ghi sampleCount, p50/p95 và p99 có điều kiện. Có raw samples để kiểm lại. Máy khác và network khác cho phân phối khác. Câu hỏi tiếp theo: Warm-up có tính vào số đo không?

[Mã để bắt đầu](../../apps/web/src/hooks/useTransaction.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 43. Vì sao tách audit full và production?

Toolchain cài để compile/test có đồ thị khác khi bỏ dev dependencies.

Đọc hai kết quả npm audit và npm explain zod. Production sạch vẫn còn nghĩa vụ xem HIGH full audit. Không có chữ ký chấp nhận rủi ro của chủ dự án. Câu hỏi tiếp theo: Bản Zod nào vá được?

[Mã để bắt đầu](../../apps/web/src/hooks/useTransaction.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 44. Tại sao lại cần bốn ZIP?

Người demo cần runtime gọn, người chấm cần đủ mã và raw evidence.

REVIEW kết hợp đúng byte của SOURCE và EVIDENCE. DEMO dùng danh mục file và script tối giản. Lịch sử trong gói có thể ghi kết quả ở version trước. Câu hỏi tiếp theo: Làm sao tìm kết luận hiện hành?

[Mã để bắt đầu](../../apps/web/src/hooks/useTransaction.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 45. Vì sao checksum ở ngoài ZIP?

Tính SHA sau khi đóng gói để người nhận có thể kiểm chính byte họ tải.

Mỗi archive có manifest nội bộ. Sidecar ngoài ghi tên, size, SHA; gói tổng có checksum riêng. Checksum không chứng minh danh tính người phát hành. Câu hỏi tiếp theo: Tại sao kiểm cả CRC và SHA?

[Mã để bắt đầu](../../apps/web/src/hooks/useTransaction.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 46. Vì sao giữ human signoff riêng?

Một test tự động có thể khẳng định hành vi phần mềm nhưng không thay lời hai người sử dụng thiết bị thật.

So command ledger với phiếu ca DUO có thiết bị, hai xác nhận, receipt và nguồn mã. Thiếu chứng cứ thì giữ NOT TESTED. Câu hỏi tiếp theo: Cần gì để chuyển gate E?

[Mã để bắt đầu](../../apps/web/src/hooks/useTransaction.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

### 47. Đưa hệ thống lên public còn thiếu gì?

Cần quyền deploy, RPC testnet, ví test, TLS, cấu hình origin và xác minh trên thiết bị.

docs/DEPLOYMENT.md và phiếu PUBLIC mô tả kiểm địa chỉ, receipt, health, cookie và camera. Hardhat không đo độ trễ hoặc finality của Sepolia. Câu hỏi tiếp theo: Điều kiện dừng triển khai là gì?

[Mã để bắt đầu](../../apps/web/src/hooks/useTransaction.ts) · [Hồ sơ kiểm chứng](../evidence/master-v5/suite-results.json)

