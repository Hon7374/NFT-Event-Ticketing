# Nghiệm thu tại thiết bị thật · V5

## V5.1 · QR ảnh và camera

Trên deployment thử nghiệm riêng, Organizer tạo sự kiện đang trong giờ check-in và cấp quyền cho hai ví Staff khác nhau. Buyer mua hai vé, xác nhận owner rồi ký QR và tải PNG. Ghi token, nonce, used, contract, chainId và giờ UTC. Tải ảnh không gia hạn 90 giây của proof.

| Ca trực tiếp | Thao tác | Chứng cứ và kết quả cần đối chiếu |
|---|---|---|
| H1 · MetaMask | Mua, ký, tải PNG và gửi cho máy Staff. Staff nhập đúng PNG, verify, thử Reject, sau đó xác nhận | Ảnh popup đã che dữ liệu riêng, receipt, token, nonce và used trước/sau |
| H2 · camera | Allow/Deny, cấp lại quyền, chuyển camera → ảnh → camera; đóng trang | Preview, chỉ báo camera tắt sau khi đóng, ảnh lỗi và khôi phục |
| H3 · hai người | Hai máy, hai Staff xác minh cùng ảnh trước khi ai gửi; đổi bên gửi trước với vé mới | Hai xác nhận độc lập, hai kết quả, tối đa một receipt thành công và một confirmed row |
| H4 · proof cũ | Thử lại với vé đã dùng, ảnh hết hạn, vé chuyển chủ | Thông báo đúng nguyên nhân và không có lần check-in thứ hai |
| H5 · di động/mạng | Thử trình duyệt ví trên máy thật, ngắt mạng trước gửi và khi pending rồi nối lại | Thiết bị, phiên bản, hash đang chờ và receipt cuối |
| H6 · public | Chỉ thực hiện khi có môi trường Sepolia/HTTPS được cấp phép | Chain, liên kết receipt và kiểm tra secure context |

Trạng thái V5.1 ban đầu của H1, H2, H4, H5 và H6 là **NOT TESTED**. H3 trên cặp thiết bị đã khai báo đang **BLOCKED** vì laptop B chạy Windows 7 và người dùng báo chưa cài được MetaMask. Ký xác nhận của hai người vẫn **NOT TESTED**. Khi có một thiết bị B với ví thử nghiệm hoạt động, cấp quyền cho địa chỉ ví B ở đúng sự kiện và chạy H3. Với laptop B chỉ hiển thị PNG, máy A vẫn có thể kiểm camera của riêng máy A trong H2. Camera trên thiết bị phụ cần HTTPS tin cậy hoặc localhost. Để xuất trình vé, Buyer ký và tải một PNG mới từ đúng deployment thử, ghi UTC lúc tạo; PNG minh chứng đóng gói đã hết hạn. Tạo thư mục mới `docs/evidence/manual-v5.1/<UTC-session>/` cho phiếu, ảnh đã che dữ liệu riêng và receipt sau buổi kiểm.

Mỗi người tự lưu phiếu theo mẫu ở docs/MANUAL_V5.md; ghi phiên bản V5.1 và fingerprint trong RELEASE_FREEZE.json. Lưu ảnh đã che mã còn hiệu lực, receipt và phiếu tại thư mục evidence mới của phiên. Các ca trên chưa có signoff V5.1. Máy B chỉ hiển thị QR không chứng minh hai người có hai ví.


Tạo bản sao phiếu JSON cho mỗi phiên. Ghi UTC, thiết bị, người thao tác (bí danh), phiên bản trình duyệt/MetaMask, chain, contract, event, token và fingerprint. Ghi thực tế quan sát trước khi chọn PASS, FAIL, BLOCKED hoặc NOT TESTED. Chụp màn hình đã che thông tin riêng và QR còn hiệu lực. Lưu receipt JSON cùng hash nếu đã broadcast. Khi ví chặn gửi, ghi nguyên thông báo và đánh dấu không có hash. Xác nhận riêng của hai người là điều kiện của ca DUO.

Dùng [hướng dẫn demo](DEMO_README.md) trên deployment riêng. Organizer cấp quyền cho hai địa chỉ khác nhau trên đúng event. Buyer chuẩn bị 5 vé chưa dùng. Cả hai máy dùng đúng RPC và cùng block hash deployment. Nếu thử qua LAN, chỉ cho máy B đi qua cổng chuyển tiếp được phép và dùng localhost trên máy B cho camera. Kết thúc thì đóng relay. Mỗi cuộc đua cần một QR mới. Cả hai chụp trạng thái verify trước khi ai confirm. Ghi hash, nonce, used, logIndex và ảnh từ cả hai thiết bị, kể cả phía thua. Nếu lần gửi sau bị chặn ở ước lượng gas, ghi rõ điều đó. Khi thử pending chỉ tạm ngừng automine trên chain thử riêng, bật lại ngay sau khi mine. Ví thật do người thử điều khiển.

[Phiếu từng ca](evidence/master-v5/manual-cases.json) · [Quy trình ký nghiệm thu](HUMAN_SIGNOFF.md)

| Ca | Vai trò | Thao tác | Mong đợi |
|---|---|---|---|
| MM03 | Staff | Mở trang mới, bấm Kết nối, chọn đúng account | Header hiển thị đúng địa chỉ |
| MM-AUTH | Staff | Mở Check-in và ký thông điệp đăng nhập | Phiên có đúng địa chỉ và quyền theo sự kiện |
| MM-AUTH-R | Staff | Đăng xuất, kết nối và Reject yêu cầu ký | Không tạo phiên xác thực |
| MM05 | Buyer | Chuyển từ Buyer sang Staff đang kết nối | Header, dữ liệu vé và quyền đổi theo ví |
| MM06 | Buyer | Chuyển sang mạng ngoài local rồi quay về | UI nhận sai chain và khôi phục trên 31337 |
| MM-CREATE | Organizer | Tạo metadata, xác nhận giao dịch, xem trang quản lý | Receipt thành công, EventCreated và eventId khớp |
| MM-BUY | Buyer | Chọn event đang bán, mua một vé và xác nhận | Receipt thành công, sold và revenue tăng đúng |
| MM-OWNER | Buyer | Mở Vé của tôi, đối chiếu getTicketStatus và Transfer mint | Chủ hiện tại là Buyer, used=false |
| MM-QR | Buyer | Chọn vé chưa dùng và tạo QR, đọc domain trong popup | Đúng chain, contract, token, nonce, deadline |
| MM-MOVE | Buyer | Gửi vé mới cho tài khoản test khác, đợi receipt | owner đổi, nonce tăng |
| MM-OLD | Staff | Quét proof của chủ cũ còn thời hạn | Không cho check-in |
| MM-GRANT | Organizer | Cấp quyền cho ví test mới ở một sự kiện | Ví thấy đúng sự kiện sau xác thực |
| MM-REVOKE | Organizer | Thu hồi Staff rồi thử xác nhận với Staff này | Không phát sinh check-in thành công |
| MM-IN | Staff | Xác minh proof mới, ký giao dịch | Receipt status=1, used=true và một lịch sử confirmed |
| MM-REPEAT | Staff | Quét lại proof còn hạn vừa dùng | Thông báo đã sử dụng, không có log confirmed thứ hai |
| MM-WITHDRAW | Organizer | Rút doanh thu event sang ví test và xem receipt | withdrawable giảm đúng, receipt khớp người nhận |
| MM09 | Buyer | Bấm mua rồi Reject popup | Hết busy, không có vé mới |
| MM-CANCEL | Buyer | Trên chain thử riêng giữ tx pending, chọn Cancel, mine | Receipt huỷ không được hiển thị thành công mua vé |
| MM-REPRICE | Buyer | Gửi giao dịch local, Speed Up, mine bản thay | Hash cuối khớp receipt thực hiện nghiệp vụ |
| MM-DISCONNECT | Buyer | Ngắt kết nối dApp trước khi tx được mine, kết nối lại | UI không gán success cho phiên cũ, đối chiếu chain |
| MM-SWITCH | Buyer | Chuyển mạng khi tx pending, quay lại sau khi mine | UI giữ đúng scope, đọc lại vé trên chain gốc |
| CAM-ALLOW | Staff | Mở scanner và cho phép camera | Preview trực tiếp từ camera đúng thiết bị |
| CAM02 | Staff | Đặt Ask rồi chọn Block và bật scanner | Thông báo quyền, không treo |
| CAM-RESTORE | Staff | Đổi site permission sang Allow, mở lại camera | Preview và quét hoạt động |
| CAM01 | Staff | Đưa màn hình QR của Buyer trước ống kính rồi check-in | Đọc đúng vé và receipt status=1 |
| CAM-EXPIRED | Staff | Chờ hết countdown rồi quét cùng ảnh | Từ chối vì hết hạn |
| CAM04 | Staff | Quét lại đúng proof ngay sau receipt và trước deadline | Từ chối vì đã dùng |
| CAM-EVENT | Staff | Chọn event khác với eventId của QR | Không cho gửi sai event |
| CAM-SIG | Staff | Quét QR test có chữ ký không khớp nội dung | Bị từ chối |
| CAM-MOVED | Staff | Giữ ảnh QR cũ, chuyển NFT rồi quét trước deadline | Chữ ký hoặc nonce cũ bị từ chối |
| CAM-LOOP | Staff | Giữ điện thoại trong khung rồi xác nhận một lần | Một giao dịch thành công |
| CAM-REOPEN | Staff | Đóng preview rồi bật lại, quét vé mới | Camera được giải phóng và mở lại được |
| CAM-NEXT | Staff | Reject giao dịch vé 1 rồi quét vé 2 | Không còn busy cũ, xác minh đúng token mới |
| DUO-A | Staff A+B | Hai người xác minh cùng QR vé mới trước khi ai gửi, A confirm rồi B confirm | Một receipt thành công, một bên từ chối/revert, nonce tăng 1 |
| DUO-B | Staff A+B | Dùng vé mới và cho B gửi trước A | Một dòng confirmed, phía thua quét được vé kế |
| DUO-REVOKE | Organizer+Staff | Staff verify rồi Organizer thu hồi, Staff tiếp tục gửi | Quyền mới được áp dụng, used giữ nguyên |
| DUO-TRANSFER | Buyer+Staff | Staff verify rồi Buyer chuyển vé, gửi proof cũ | Không check-in được bằng proof cũ |
| DUO-EXPIRY | Buyer+Staff | Staff verify, đợi qua deadline rồi confirm | Không tiêu nonce, không phát log thành công |
| MOBILE-VIEW | Buyer | Mở trang trên điện thoại thật, vào danh sách, chi tiết, ví, quay lại | Không che nút, không cuộn ngang mất nội dung |
| MOBILE-WALLET | Buyer | Kết nối bằng trình duyệt ví hỗ trợ rồi ký QR | Đúng ví, QR hiển thị rõ |
| MOBILE-SCAN | Staff | Cho phép camera trên secure context, quét và confirm | Đúng event/token và receipt |
| MOBILE-LONG | Buyer | Mở event tên dài với địa chỉ ví đầy đủ | Vẫn đọc và bấm được hành động chính |
| MOBILE-STATE | Buyer | Giữ giao dịch pending rồi từ chối bước kế | Trạng thái và thông báo đọc được |
| NET-BEFORE | Staff | Ngắt Wi-Fi rồi thao tác xác minh | Lỗi rõ ràng, không báo thành công |
| NET-VERIFY | Staff | Xác minh vé, ngắt mạng trước khi gửi | Không ghi nhận receipt giả |
| NET-PENDING | Buyer | Ghi hash mua, ngắt mạng khi chờ receipt | Không báo success thiếu receipt |
| NET-RECOVER | Buyer | Khôi phục Wi-Fi, kết nối lại ví và đọc receipt cũ | Hiển thị đúng chain, không tự gửi trùng |
| NET-ONCE | Staff | Mở lịch sử và đọc nonce/used của vé đã hoàn tất | Một dòng confirmed cho một check-in |
| PUBLIC-SEPOLIA | Organizer | Sau khi được phép, deploy ví test và ghi chainId, address, tx, explorer, chạy một vòng mua/check-in | 11155111, receipt và ownership khớp |
| PUBLIC-HTTPS | Staff | Khi có host được duyệt, kiểm tra TLS, origin, cookie, camera, API health và receipt | Secure context, phiên và luồng ví trên deployment được phép |
