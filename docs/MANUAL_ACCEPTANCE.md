# Nghiệm thu MetaMask, camera và người thao tác

V6.1 cần biên bản mới gắn fingerprint của ứng viên cho MetaMask thật, camera vật lý, hai người, hai thiết bị, mobile, gián đoạn mạng, Sepolia và HTTPS. Các kết quả ghi ở những mục lịch sử bên dưới thuộc phiên bản tương ứng. [Gate J](MASTER_V6_1_FINAL_REPORT.md)

V6 **NOT TESTED** cho trình duyệt có MetaMask thật, camera thật, hai thiết bị, mobile, mất mạng và Sepolia. Bổ sung biên bản theo fingerprint deployment V2, tx receipt, giá mua gốc, chủ vé khi hủy và giá trị hoàn. E2E dùng ví thử trên EVM local được ghi riêng.

## V5.1 · QR ảnh và camera

Xem [checklist thiết bị và PNG của V5.1](MANUAL_V5.md). Chọn file hoặc quét camera là hai ca riêng.


## Biên bản V4

Trạng thái hiện tại của MetaMask extension, camera vật lý, hai người, hai thiết bị, điện thoại, Sepolia và HTTPS public là **NOT TESTED**. Dùng ba tài khoản thử local trong [hướng dẫn demo](DEMO_README.md). Ở mỗi ca bên dưới ghi trình duyệt, phiên bản extension, chuỗi, eventId/tokenId, UTC, kết quả mong đợi/thực tế, ảnh không chứa bí mật và receipt nếu có. Lưu minh chứng mới trong một thư mục có ngày riêng. Hai người ghi nhận và ký độc lập vào [phiếu xác nhận](HUMAN_SIGNOFF.md).

Bổ sung lượt camera với QR hết hạn, sai sự kiện và quét lặp; thử mở lại sau khi mất quyền. Với hai máy, cho hai staff kiểm tra cùng QR trước khi một máy gửi giao dịch. Đối chiếu receipt, nonce và đúng một dòng confirmed. Máy thua phải hiện lỗi và nhận mã vé kế tiếp ngay trong cùng trang. Ghi riêng ca chuyển NFT, thu hồi staff, từ chối giao dịch, đổi mạng khi đang chờ và mất kết nối thực tế.

**27/11/2026 · V3.** Chưa chạy lại 14 ca MetaMask Extension và 5 ca camera vật lý. Hai người và hai thiết bị độc lập, điện thoại thật và mất kết nối mạng trên thiết bị thật đều có trạng thái NOT TESTED. Giữ Chrome và phiên bản ví, vai trò, giờ, event/token, kết quả cùng receipt cho mỗi lần ký. Dùng checklist bên dưới và [phiếu hai người](HUMAN_SIGNOFF.md).

## Đợt khôi phục 24/11/2026

Đợt này chạy lại kiểm thử phần mềm trong Chromium tự động với EIP-1193 bridge trên EVM/Mongo cô lập. Đây không phải lần kiểm thử MetaMask Extension hay camera vật lý. Kết quả 14 ca MetaMask + 5 ca camera bên dưới là hồ sơ lịch sử đã xác minh file và hash, không gán thành kiểm thử thủ công mới. Human signoff độc lập vẫn **NOT TESTED**.

V2 thay đổi API list/owner và tooling; giữ nguyên frontend QR/scanner, EIP-712, contract và schema. Không ghi test bridge thành kiểm thử thiết bị thật. Các kết quả 14 MetaMask + 5 camera trong [results.json](evidence/manual-acceptance/results.json) là **19 technical PASS lịch sử** trên profile test, có camera ACER thật và người dùng cầm điện thoại. Không phải 19 ca hai người thao tác độc lập; không chạy lại toàn bộ trong V2.

Minh chứng gốc và [chain verification](evidence/manual-acceptance/final-chain-verification.json) được giữ nguyên hash. [Phiên improvement](evidence/improvement/latest.json) có kiểm tra MetaMask Extension thật nhấn QR nhanh/reject/retry; đó cũng là phiên trước V2, không gán thành PASS mới.

## Trạng thái hiện tại

| Phạm vi | Trạng thái / giới hạn |
| --- | --- |
| 19 ca thiết bị phiên 14/11 | PASS lịch sử, xem record gốc; không phải fresh V2 |
| Browser E2E khôi phục | PASS 27/27 development và 27/27 production với EIP-1193 provider thử nghiệm, EVM/Mongo cô lập; xem [báo cáo chạy](FINAL_RESTORATION_TEST_REPORT.md) |
| MetaMask Extension chạy lại | NOT TESTED trong lượt khôi phục; E2E không mở popup ví; hồ sơ thiết bị cũ được giữ nguyên |
| Camera vật lý chạy lại | NOT TESTED; mã scanner/QR không đổi, giữ kết quả cũ |
| Chrome cá nhân / Google account | NOT TESTED; không có kết nối browser cá nhân khả dụng trong phiên công cụ hiện tại |
| Hai người thao tác độc lập | NOT TESTED; [checklist riêng](HUMAN_SIGNOFF.md) |

403 là lỗi của lần kết nối lịch sử, chưa được tái hiện trong V2; không coi nó là lỗi hiện tại của sản phẩm. Không can thiệp profile, sao chép cookie, mở tệp credentials hoặc yêu cầu gửi mật khẩu/seed. Nếu công cụ không kết nối chính thức được, người dùng thao tác trực tiếp theo checklist dưới đây.

## Chuẩn bị kiểm thử mới

Giữ MongoDB/Hardhat/API/web hiện có; `npm run demo:check` READY; chain31337, đúng contract từ /api/config. Dùng ba ví test Admin/Buyer/Staff riêng, đúng quyền event, ETH local. Cần camera thật và điện thoại/màn hình khác hiển thị QR đang hạn. Mỗi lần chạy dùng thư mục evidence mới và lưu mạng/contract/event/token, UTC, người thao tác, ảnh không bí mật và tx hash/receipt. Không gửi khóa hoặc mật khẩu vào chat.

PASS chỉ khi có kết quả thực tế và minh chứng; FAIL là đã thử nhưng sai mong đợi; BLOCKED là đã bắt đầu nhưng bị cản bởi điều kiện môi trường; NOT TESTED là chưa thử. Thiếu ảnh/receipt cần thiết không được điền PASS. Các ID trong bảng là hướng dẫn lần chạy mới; ID/provenance lịch sử đọc đúng file gốc.

| Ca | Mục tiêu | Thao tác / kết quả cần ghi | Lần chạy mới V2 trên thiết bị |
| --- | --- | --- | --- |
| MM01 | Không cài extension | Trong profile không có MetaMask, mở localhost:5173, bấm Kết nối ví và ghi nguyên văn toast. Nếu profile hiện tại có extension nhưng khóa, dùng profile mới không cài extension cho ca này. Mong đợi: Thông báo hướng dẫn cài ví; không có địa chỉ đã kết nối hoặc phiên giả. | NOT TESTED |
| MM02 | Chưa cấp quyền website | Sau khi cài/mở khóa, thu hồi riêng quyền kết nối localhost trong MetaMask nếu từng cấp; reload web trước khi approve. Mong đợi: Không lấy địa chỉ/quyền của tài khoản chưa được cấp cho website. | NOT TESTED |
| MM03 | Approve kết nối #0 | Chọn Hardhat Local và Admin #0 trong extension; bấm Kết nối ví trên web, approve popup. Ghi địa chỉ header, chainId, phiên bản trình duyệt và extension. Mong đợi: Header khớp Admin #0; chainId 31337; chưa tự suy ra đã đăng nhập API nếu chưa ký nonce. | NOT TESTED |
| MM04 | Reject kết nối | Thu hồi kết nối của localhost để có popup thật; bấm kết nối lại rồi chọn Reject/Cancel trong MetaMask. Mong đợi: Có thông báo từ chối, nút hết busy, không có phiên/địa chỉ kết nối mới do thao tác bị từ chối. | NOT TESTED |
| MM05 | Đổi ba tài khoản | Approve các tài khoản cần dùng cho localhost, đổi #0 → #1 → #2 trong extension. Quan sát header, Vé của tôi và trang tổ chức/check-in sau mỗi lần; cấp quyền site cho tài khoản mới nếu MetaMask yêu cầu. Mong đợi: Hiển thị đúng tài khoản được cấp; NFT và phiên quyền được làm mới; không giữ quyền của ví trước. | NOT TESTED |
| MM06 | Đổi mạng | Trong extension chuyển khỏi 31337 sang mạng khác, ví dụ Sepolia; chỉ chuyển mạng, không gửi giao dịch trên mạng đó. Mong đợi: Web nhận chainChanged, hiển thị sai mạng và không tiếp tục dùng phiên quyền cũ. | NOT TESTED |
| MM07 | Chặn sai mạng và chuyển lại | Khi còn ở mạng khác, mở /admin hoặc /checkin; thử hành động cần đúng mạng, sau đó dùng nút chuyển về Hardhat Local và approve popup. Mong đợi: Nghiệp vụ bị chặn khi sai chain; chuyển lại chainId 31337 mới được tiếp tục. | NOT TESTED |
| MM08 | Không đủ ETH | Tạo thêm một tài khoản test mới trong MetaMask có 0 ETH trên local (ba ví Hardhat mặc định đều có tiền); thử mua vé sự kiện đang mở. Ghi địa chỉ công khai và thông báo. Mong đợi: Thiếu tiền/gas được báo rõ; không mint NFT hoặc tăng sold/revenue. Không chuyển tài sản thật để thực hiện ca này. | NOT TESTED |
| MM09 | Reject giao dịch | Buyer #1 mở sự kiện đang bán; bấm mua, khi popup giao dịch hiện thì Reject. Có thể lặp với popup check-in sau preflight hợp lệ. Mong đợi: Web báo từ chối, hết pending/busy; không có receipt thành công hoặc NFT/used mới. Chữ ký đăng nhập và popup giao dịch là hai bước khác nhau. | NOT TESTED |
| MM10 | Pending thực tế | Khi sẵn sàng, chạy node .local/manual-acceptance-tools.mjs pending-on. Buyer #1 mua 3 vé qua web và Confirm trong MetaMask. Chưa mine; lưu hash, ảnh trạng thái pending và thử nhấn lặp. Mong đợi: Có hash pending; nút bị khóa; chưa có receipt status=1 và chưa có NFT mới. Đây là tx MetaMask thật trên EVM local, không dùng bridge. | NOT TESTED |
| MM11 | Confirmed và mint thật | Admin tạo event qua UI như bước chuẩn bị và lưu hash EventCreated. Sau MM10 chạy node .local/manual-acceptance-tools.mjs mine. Chờ web xác nhận, ghi hash mua và tokenId; kiểm tra bằng công cụ tx. Mong đợi: Receipt status=1; log EventCreated/TicketPurchased và Transfer mint (from zero) đúng contract. NFT thuộc Buyer #1; không thông báo thành công sớm. | NOT TESTED |
| MM12 | Contract revert thật | Dùng vé chưa sử dụng: Buyer ký QR mới, Staff #2 preflight. Tắt automine, Staff Confirm check-in trong MetaMask khi QR vẫn còn hạn. Để tx pending cho đến quá deadline ít nhất 5 giây rồi chạy mine; không sửa JSON hoặc signature. Mong đợi: Receipt của tx thực tế status=0 (ví dụ ProofExpired), UI báo lỗi; vé vẫn chưa used, nonce không bị tiêu thụ. Nếu ví chặn gửi hoặc chưa có receipt=0, ghi BLOCKED/NOT TESTED, không suy ra PASS từ cảnh báo. | NOT TESTED |
| MM13 | Vé của tôi và dashboard | Sau mua confirmed, Buyer mở /my-tickets, Admin mở dashboard và quản lý đúng event. Đối chiếu tokenId/owner, số vé bán, doanh thu và withdrawable với chain. Mong đợi: NFT hiện tự động; số liệu đúng giao dịch đã xác nhận. Ví dụ mua 3 vé giá 0.001 ETH thì sold tăng 3 và revenue tăng 0.003 ETH. | NOT TESTED |
| MM14 | Thu hồi quyền khi đổi ví | Ở /admin bằng Admin hoặc /checkin bằng Staff đã xác thực, đổi sang Buyer #1 trong extension rồi thử tiếp tục thao tác đặc quyền. Mong đợi: Quyền phiên cũ không còn áp dụng; frontend/API/contract từ chối thao tác thiếu quyền. | NOT TESTED |
| CAM01 | Cho phép camera, quét QR thật | Dùng profile Buyer riêng để ký QR 90 giây và hiển thị trên màn hình phụ. Trong profile Staff #2 mở /checkin, chọn event, bật camera và Allow. Đưa QR vật lý vào khung; không dán JSON cho ca này. Bấm kiểm tra, Confirm tx trong MetaMask và lưu hash. Mong đợi: Camera thật đọc được QR; preflight đúng owner/event/nonce; chỉ receipt status=1 mới ghi used=true. Ảnh phải thể hiện thao tác/khung camera thực tế, không phải ảnh bridge. | NOT TESTED |
| CAM02 | Từ chối quyền camera | Trong profile Staff đã đăng nhập, đặt quyền camera của localhost về Ask hoặc Block rồi mở scanner và chọn Block/Deny. Lưu thông báo; sau đó đổi về Allow để tiếp tục ca khác. Mong đợi: Thông báo quyền bị từ chối; có thể dùng JSON fallback. Fallback không được tính là quét camera thành công. | NOT TESTED |
| CAM03 | Thiếu camera hoặc camera đang bận | Với webcam USB, rút thiết bị rồi mở scanner; hoặc để ứng dụng khác thật sự giữ thiết bị độc quyền rồi thử. Nếu hệ điều hành chia sẻ camera cho nhiều ứng dụng, ghi rõ nhánh busy chưa tái hiện, không giả lập lỗi. Mong đợi: Có thông báo đúng thiếu/bận thiết bị; không loading vô hạn, JSON fallback vẫn có. Ghi chính xác nhánh nào đã thực hiện. | NOT TESTED |
| CAM04 | Quét lại vé đã used | Ngay sau CAM01 và khi cùng QR vẫn còn hạn, đưa lại đúng QR đó vào camera, xác minh lần nữa. Ghi tokenId/hash check-in lần đầu, thông báo lần sau và ảnh. Mong đợi: Bị từ chối do vé đã sử dụng; không có giao dịch check-in thành công thứ hai. Chỉ thấy QR hết hạn không đủ để PASS ca dùng trùng. | NOT TESTED |
| CAM05 | Hai người check-in cùng vé | Chọn NFT khác chưa dùng. Hai người dùng hai profile/thiết bị độc lập: Staff #2 và Admin #0 (Organizer cũng có quyền check-in). Cả hai quét vật lý cùng QR còn hạn và preflight trước khi ai Confirm. Có thể tắt automine, cả hai Confirm rồi mine. Lưu cả hai kết quả/hash nếu được broadcast. Mong đợi: Tối đa một tx thành công và một TicketCheckedIn cho token; bên kia nhận lỗi/revert. Hai tab cùng profile hoặc hai thao tác tuần tự sau khi vé đã used không đủ để chứng minh cạnh tranh thật. | NOT TESTED |

CAM02 cần thực sự bấm Chặn; bấm Cho phép không chứng minh ca từ chối. CAM03 không thay test giả lập thành kết quả thiết bị vật lý. CAM05 lịch sử có race receipt kỹ thuật status1/status0, nhưng hai người tự thao tác vẫn NOT TESTED. Khi camera không mở: kiểm tra quyền/site/HTTPS/ứng dụng đang giữ; fallback JSON giúp vận hành nhưng không hoàn thành ca camera thật.

Mẫu ghi nhận: `id, status, performedAt, operator, browserVersion, network, contract, eventId, tokenId, steps, observed, screenshots[], transactionHashes[], receipts[], limitation`. Không có trường private key, seed, mật khẩu hoặc cookie.
