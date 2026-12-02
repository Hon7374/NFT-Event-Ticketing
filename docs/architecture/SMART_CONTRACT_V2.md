# Hợp đồng NFTicket V2

`EventTicketNFTV2` là một deployment ERC-721 độc lập dùng Solidity 0.8.28, Cancun, optimizer 200 và OpenZeppelin 5.6.1. Hàm `CONTRACT_VERSION()` trả `2`. `getEventDetails` giữ các trường V1. `getTicketStatus` bổ sung giá hoàn, điều kiện claim và trạng thái đã hoàn. ABI được sinh từ artifact qua `npm run compile`.

Organizer tạo event, đặt quyền Staff và quản lý bán. Chủ vé ký EIP-712 với domain `NFTicket`, version `1`, chain ID và địa chỉ hợp đồng. NFT khóa chuyển từ khi đã dùng hoặc event đã hủy. Các giao dịch thanh toán có kiểm tra quyền, cập nhật sổ trước khi gửi ETH và khóa reentrancy dùng chung. Xem [chính sách](REFUND_POLICY.md) và [kế toán](ESCROW_ACCOUNTING.md).

Trong phạm vi tự rà soát, ERC-721 receiver có thể từ chối nhận và làm revert giao dịch mua của chính ví đó. ERC-1271 được xử lý qua OpenZeppelin khi kiểm chữ ký check-in. Khoản hoàn gửi đến địa chỉ chủ vé chọn nên hợp đồng nhận có thể thất bại riêng và thử lại. Thời gian block quyết định ranh giới và được kiểm tại mọi thao tác tài chính. Phần mềm vận hành cần thông báo rõ giờ mở check-in và chính sách cho gián đoạn sát giờ.
