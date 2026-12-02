# Kiến trúc NFTicket

V6.1 chốt sở hữu của cả lô trước callback ERC-721 và giữ ledger V2 theo từng event. Discover lọc đọc một snapshot theo block, chia sẻ phần RPC giữa các yêu cầu đồng thời. Metadata MongoDB chỉ được gắn khi khớp organizer và URI trên chain. [Bảo mật contract](security/SMART_CONTRACT_SECURITY.md) · [Quyết toán và tranh chấp](architecture/EVENT_FAILURE_POLICY_V6_1.md)

V6 chọn ABI theo deployment. Hợp đồng V2 thêm escrow, hủy, hoàn và quyết toán. Indexer chiếu lịch sử theo scope và đọc lại chain sau reorg. Overlay staging có reverse proxy, secret mounts và endpoint giám sát riêng. [Contract V2](architecture/SMART_CONTRACT_V2.md) · [Sao lưu](operations/BACKUP_POLICY.md) · [Giám sát](operations/MONITORING.md).

Hệ thống gồm React SPA, Express API, MongoDB và hợp đồng `EventTicketNFT` trên EVM. Ví người dùng ký mọi giao dịch thay đổi chain; API không giữ private key hoặc gửi giao dịch thay người dùng.

| Thành phần | Trách nhiệm | Nguồn sự thật |
| --- | --- | --- |
| React + Ethers BrowserProvider | Kết nối ví, tạo giao dịch, ký EIP-712, hiển thị QR và scan | Không lưu trạng thái nghiệp vụ quyết định |
| Solidity/OpenZeppelin | Vai trò, sự kiện, supply, ERC-721, ETH, nonce, check-in | Blockchain |
| Express ChainService | Đọc chain, kiểm tra quyền hiện tại, kiểm tra proof trước giao dịch | RPC và contract |
| MongoDB/Mongoose | Metadata, nonce đăng nhập, phiên, người dùng và projection log | Chỉ metadata và phiên; log là bản sao |
| Indexer | Đọc log đã đủ confirmations, cập nhật projection/cursor | Blockchain đã xác nhận |
| Shared | ABI sinh tự động, schema Zod, DTO và typed data | Mã nguồn dùng chung |

Web sử dụng Zod thông qua workspace `@nfticket/shared`. `apps/web` không khai báo thêm một dependency Zod riêng; lockfile và clean install kiểm chứng workspace dependency.

## Tạo sự kiện

1. Ví đăng nhập bằng nonce do API sinh; API cấp phiên HttpOnly.
2. POST metadata tạo bản nháp gắn organizer và scope deployment; trả metadata URI.
3. Organizer ký giao dịch `createEvent` chứa price, supply, lịch và URI.
4. Web đợi receipt, gửi transaction hash để publish metadata. API kiểm tra đúng contract, event log, organizer và confirmations.
5. Indexer cũng có thể nối bản nháp với EventCreated nếu web đóng sau giao dịch. Không cần giao dịch blockchain thành công giả để lưu trạng thái.

Metadata không có transaction xác nhận chỉ là bản nháp, không xuất hiện như sự kiện đã tạo trên danh sách public. Sửa metadata sau này chỉ đổi tên/mô tả/địa điểm/ảnh/thể loại; không sửa giá hoặc lịch đã ghi chain.

## Mua vé

API trả thông tin sự kiện đọc từ contract. Ví gọi `buyTicket` với exact `price × quantity`. Contract kiểm tra thời gian, trạng thái, supply và batch; cập nhật doanh thu rồi safe-mint. Mọi thay đổi hoàn tác nếu bất kỳ bước nào revert. Web đợi receipt status=1 rồi làm mới vé và yêu cầu đồng bộ lịch sử.

## Check-in

Chủ vé ký EIP-712. Domain bao gồm tên NFTicket, version 1, chainId và verifyingContract. QR mang token/event/nonce/deadline và signature; API không tạo chữ ký thay chủ vé.

Staff chọn sự kiện đã cấp quyền, đọc QR, gọi API để kiểm tra và hiển thị kết quả. Giao dịch `checkInWithProof` tự kiểm tra lại độc lập, vì trạng thái có thể đổi sau bước API. Chỉ giao dịch thành công phát `TicketCheckedIn`; log xác minh API `verified` không đồng nghĩa check-in thành công.

## Đồng bộ và reorg

- Mỗi scope = chainId + địa chỉ hợp đồng + deploy blockHash. Reset node không tái sử dụng projection của deployment cũ.
- Cursor lưu blockNumber và blockHash. Indexer xử lý lô tối đa 500 block; một promise khóa các lần gọi đồng thời trong tiến trình.
- Unique index `(scope, transactionHash, logIndex)` chống lặp. Chỉ nhận log đến `latest - confirmations + 1`.
- Kiểm tra cursor blockHash; nếu đổi thì xóa projection log của scope, bỏ liên kết eventId và phát lại từ deployment. Metadata nháp vẫn giữ nguyên.
- Kiểm tra hash block cuối lô trước/sau khi đọc để phát hiện reorg đang xảy ra; khi lệch, projection được dọn và lần sau xây lại.
- Đây là indexer đơn tiến trình cho MVP. Không chạy nhiều instance API đồng thời trên cùng database khi chưa thêm distributed lock. Chain/RPC vẫn là nguồn quyết định, kể cả khi indexer chậm.

## Khả năng vận hành

`/api/health` kiểm tra MongoDB, receipt deploy và trạng thái indexer. API từ chối khởi động khi config/deploy không khớp. `deploy` đồng bộ ABI dùng chung và địa chỉ runtime; web tải config qua API, không cần sửa source địa chỉ sau mỗi lần deploy.

Build API bằng tsup, web bằng Vite. Cấu hình production và HTTPS/CORS cần điều chỉnh theo máy chủ thực; môi trường được kiểm chứng của dự án là Windows local. Không có bên thứ ba lưu dữ liệu người dùng hoặc mô phỏng thanh toán.

Tài liệu nền tảng đã tham khảo: [Hardhat 3 configuration](https://hardhat.org/docs/reference/configuration), [Hardhat Ethers testing](https://hardhat.org/docs/guides/testing/using-ethers), [OpenZeppelin ERC-721](https://docs.openzeppelin.com/contracts/5.x/api/token/erc721), [OpenZeppelin EIP-712/SignatureChecker](https://docs.openzeppelin.com/contracts/5.x/api/utils/cryptography), [Ethers providers](https://docs.ethers.org/v6/api/providers/), [Express security](https://expressjs.com/en/advanced/best-practice-security/).

## Thay đổi V2

EventService.page chỉ tối ưu danh sách không lọc; đường lọc đầy đủ vẫn giữ nguyên. EventService.tickets chia sẻ clock/event view trong một response, ownership và nonce luôn đọc lại mỗi request. Không thêm cache liên request, không chuyển nguồn quyết định từ chain sang MongoDB. Bộ đóng gói hiện hành là scripts/release.py; runner scripts/checks.mjs ghi phiên riêng để không ghi đè evidence lịch sử.
