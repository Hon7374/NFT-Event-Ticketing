# Rà soát hợp đồng V2

## Bản sửa V6.1

`buyTicket` chốt doanh thu, nghĩa vụ escrow, dải token ID và quyền sở hữu cả lô trước khi gọi receiver. Mỗi callback giữ thứ tự token ID và tham số ERC-721. Nếu receiver từ chối bất kỳ vé nào, EVM hoàn tác cả lô, tài sản nhận và số thứ tự vé. Receiver có thể quan sát các vé phía sau từ callback đầu tiên, và quyền chuyển/approve theo ERC-721 vẫn áp dụng. Các thao tác mua, hoàn, hủy, quyết toán, rút và check-in cùng dùng khóa reentrancy. Tạo event, quản lý role và invalidate proof giữ quy tắc quyền riêng.

Kiểm lại với `npm run compile`, `npm run test -w @nfticket/contracts` và `FOUNDRY_PROFILE=audit forge test -vv`. Từ workspace contracts, Slither 0.11.6 có thể đọc Hardhat build-info bằng `slither . --compile-force-framework hardhat --hardhat-ignore-compile --filter-paths "node_modules|contracts/test|contracts/EventTicketNFT.sol"`. Hai kịch bản EVM dùng `halmos --contract EscrowSymbolicTest --function check_ --forge-build-out .cache/forge/out --loop 12`. Kịch bản Halmos giới hạn miền giá, lịch event, lượng vé và chuỗi gọi được mô hình hóa.

Handoff kiểm toán gồm source V1/V2, contract artifact fingerprint, command ledger, Slither, Foundry, Halmos và mô hình Z3. Reviewer cần đối chiếu việc receiver thấy cả lô, khả năng transfer/approve qua callback, kiểm tra payout theo quyền và chính sách nghiệp vụ về sự kiện không diễn ra. [Báo cáo V6.1](../MASTER_V6_1_FINAL_REPORT.md)

Tài sản gồm ETH ký quỹ, quyền nhận hoàn, vé và nonce. Ví người tổ chức, ví người mua và ví kiểm vé là các chủ thể riêng. RPC, payload chữ ký và ERC-721 receiver nằm ở ngoài ranh giới tin cậy. API và indexer đọc chain. Hợp đồng vẫn kiểm điều kiện khi transaction được thực thi.

| Rủi ro | Kiểm soát hiện có | Kiểm tra local |
| --- | --- | --- |
| Rút trước quyết toán | `finalized` và quyền Organizer | Giữ ETH đến sau `eventEnd`, xác nhận rút một lần |
| Hoàn sai ví hoặc hai lần | `ownerOf`, cờ đã hoàn và khóa chuyển sau hủy | Chủ mới, owner cũ, operator, ví nhận từ chối và lần thử lại |
| Sổ kế toán chéo | Giá gốc bất biến, tổng nghĩa vụ và sổ riêng từng event | Nhiều event, phí trả khác nhau, hợp đồng dư ETH, dãy biến đổi có seed |
| Check-in sai thời điểm | TTL, domain, owner, nonce và trạng thái event | Các suite V1 và QR trước khi hủy trên V2 |
| Reorg | Log gắn scope, hash/cursor và replay | Hoàn tiền và hủy bị roll back, xác minh receipt cũ thất bại |
| External call | Checks, effects, interactions và khóa reentrancy | Receiver từ chối nhận ETH và test hồi quy V1 |

## Kết quả phân tích

- Slither 0.11.6 đọc build info Hardhat 2 ở cùng Solidity 0.8.28. 11 kết quả gồm 1 Medium `reentrancy-no-eth`, 8 Low `timestamp`, 2 Informational `low-level-calls`. [JSON Slither](../evidence/master-v6/security/slither-raw.json).
- `buyTicket` ghi `ticketEvents` cho vé tiếp theo trong batch sau khi callback của vé trước hoàn tất. Mỗi vé đã mint có mapping trước khi receiver chạy. Vé chưa mint bị từ chối bởi `ownerOf` hoặc `_requireOwned`. Việc bán, hủy, quyết toán, check-in, claim và rút dùng chung khóa qua callback. Rà soát local chưa xác nhận đường thay đổi nghĩa vụ từ cảnh báo này. Đây là giả thiết kiểm toán cần reviewer bên ngoài đối chiếu với `_update` và các entry point.
- Timestamp đóng cửa sổ nghiệp vụ theo block và TTL. Actor phải chấp nhận độ chính xác của timestamp ở các ranh giới. Hai lời gọi ETH xảy ra sau khi cập nhật ledger và có kiểm tra kết quả. Nếu fail, EVM hoàn tác cả payout và ledger.
- Forge 1.7.1 chạy 128 lượt fuzz, 64 dãy invariant ở độ sâu 40, tổng 2.560 lời gọi handler và 0 revert. Dãy theo seed trong Hardhat cũng đối chiếu mỗi event sau từng thao tác. [Log Forge](../evidence/master-v6/security/forge-test.txt).
- Z3 5.4.1 báo UNSAT cho vi phạm 5 chuyển đổi của mô hình kế toán, trên các giả thiết ghi trong log. Kết quả này kiểm mô hình số nguyên và chưa bao phủ biểu tượng toàn bộ EVM bytecode. [Mô hình và kết quả](../evidence/master-v6/security/escrow-model.json).

Trạng thái kiểm toán chuyên gia bên ngoài **EXTERNAL AUDIT PENDING**.
