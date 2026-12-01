# EventTicketNFT.sol

Mã: `packages/contracts/contracts/EventTicketNFT.sol`. Solidity 0.8.28, optimizer 200 runs, EVM Cancun; OpenZeppelin 5.6.1 với ERC721Enumerable, AccessControl, EIP712, ReentrancyGuard và SignatureChecker.

## Dữ liệu

`TicketEvent` gồm eventId, organizer, price (wei), maxSupply, sold, saleStart/saleEnd/eventStart/eventEnd (Unix giây), active, metadataURI, revenue và withdrawable. `revenue` là tổng ETH từng thu; `withdrawable` là số dư chưa rút.

NFT ánh xạ `_ticketEvents[tokenId]`, `_used[tokenId]` và `ticketNonces[tokenId]`. Owner/balance/enumeration dùng ERC-721. Không lưu chuỗi mô tả dài hoặc ảnh trực tiếp trên chain; tokenURI trả metadataURI của sự kiện.

## Hàm và quyền

| Hàm | Quyền / điều kiện |
| --- | --- |
| constructor(admin) | Cấp DEFAULT_ADMIN_ROLE và ORGANIZER_ROLE cho admin khác zero |
| createEvent(...) | ORGANIZER_ROLE, kiểm tra supply, URI và lịch hợp lệ |
| getEventDetails(eventId) | Public, trả struct; dùng tên này tránh trùng `BaseContract.getEvent` của Ethers |
| updateEventStatus(id, active) | Chỉ organizer của event |
| setCheckinStaff(id, address, enabled) | Chỉ organizer của event |
| checkinRole(id), isCheckinStaff(id, address) | Tra role riêng và organizer |
| buyTicket(id, quantity) payable | Mở bán, batch/supply hợp lệ, exact msg.value, nonReentrant |
| getTicketEvent, getTicketStatus, isTicketUsed, ticketNonces | Public, tra cứu tồn tại/ownership/status |
| ownerOf, balanceOf, tokenOfOwnerByIndex, tokenURI | ERC-721; tokenURI chung cho metadata sự kiện |
| checkInWithProof(tokenId,eventId,nonce,deadline,signature) | Staff/organizer tương ứng; kiểm tra proof trên chain |
| invalidateProof(tokenId) | Chủ NFT hiện tại tăng nonce để thu hồi QR |
| withdrawEventRevenue(id,recipient) | Organizer, recipient khác zero, nonReentrant, CEI |
| grantRole/revokeRole/renounceRole | AccessControl; DEFAULT_ADMIN_ROLE quản lý organizer; staff role có role admin riêng theo event |

Giá vé, supply và lịch không có hàm sửa sau tạo. Admin là quyền gốc và có thể quản lý role; mặc định admin không có quyền rút doanh thu của sự kiện do ví organizer khác tạo. Chủ event không cần tiếp tục giữ ORGANIZER_ROLE để xử lý vé/doanh thu đã phát hành của event đó.

## EIP-712

```text
Domain: { name: "NFTicket", version: "1", chainId, verifyingContract }
CheckIn(uint256 tokenId,uint256 eventId,uint256 nonce,uint256 deadline)
```

Digest dùng `_hashTypedDataV4`. `SignatureChecker.isValidSignatureNow(currentOwner, digest, signature)` hỗ trợ EOA và ERC-1271 ở mức contract. Frontend và API dùng types trong `packages/shared` để thống nhất.

Contract kiểm tra theo thứ tự: NFT tồn tại → đúng event → quyền staff → chưa dùng → deadline chưa hết và không quá xa → nonce đúng → admission window → chữ ký owner. Sau đó đánh dấu used và nonce+1, phát log. Hai giao dịch cạnh tranh được EVM thực thi tuần tự; giao dịch thứ hai revert.

Override `_update` tăng nonce khi `from != address(0)`, kể cả tự transfer. Vé đã check-in không được transfer. Nếu transfer revert thì nonce tăng cũng bị hoàn tác.

## Sự kiện log

EventCreated, EventStatusUpdated, CheckinStaffUpdated, TicketPurchased, TicketCheckedIn, ProofInvalidated, RevenueWithdrawn và các log ERC721/AccessControl. Indexer dùng log identity `(scope, transactionHash, logIndex)`.

## Bảo vệ và giới hạn

Mua/check-in/rút tiền dùng nonReentrant; balances cập nhật trước external call. Mint batch tối đa 10, không có vòng lặp on-chain theo toàn bộ người mua. Không `tx.origin`, không khóa bí mật, không tin dữ liệu MongoDB để quyết định quyền sở hữu. Test callback ERC721 receiver, exact payment, nonce/domain, quyền và competing check-ins có trong bộ 32 test.

QR ngắn hạn vẫn có thể bị sao chép và dùng trước trong thời hạn. Permissioned staff có khả năng thông đồng; hệ thống không xác thực danh tính vật lý người cầm QR. Hợp đồng không có refund/cancel và chưa được kiểm toán độc lập.

## Đối chiếu V2 và gas

Solidity, ABI và EIP-712 giữ nguyên byte so với trước tối ưu. Đo receipt thật trên EVM cô lập: createEvent 351302 gas; mua + mint 1 NFT 221517 gas; check-in 123848 gas; withdraw 64698 gas. Mua và mint là một giao dịch atomic, không tách một số gas mint giả. Fixture/receipt ở [benchmark](evidence/optimization/20261114-234712/api-after.json). Đây không phải chi phí ETH mainnet hay tuyên bố giảm gas. Không có lý do đủ mạnh để thay protocol cho vòng tối ưu này. Metadata có fallback rõ ràng khi API chưa có bản ghi; tokenURI tập trung vẫn phụ thuộc endpoint còn sống.
