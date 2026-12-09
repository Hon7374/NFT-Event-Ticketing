# Bảo vệ NFTicket V6

Trình bày sơ đồ vòng đời, sau đó mở hai event riêng. Với event thứ nhất, mua bằng Buyer, hủy bằng Organizer và so số ETH hoàn với giá gốc. Xác minh QR bị từ chối. Với event thứ hai, đi qua `eventEnd`, quyết toán rồi rút. Đọc `totalLiability`, balance và log để chứng minh hai event độc lập.

Khi được hỏi vì sao giữ NFT sau hoàn, chỉ vào `claimRefund`, `_update`, nonce và `TicketRefunded`. Khi được hỏi vì sao đổi Hardhat, phân biệt Zod 3 trong công cụ, `ws` của Ethers và các cảnh báo range đang còn. Khi được hỏi khả năng vận hành, dùng p95 danh sách 1.430 giây ở 25 worker và diện hẹp của diễn tập khôi phục. [Mô hình tiền](../architecture/ESCROW_ACCOUNTING.md) · [Báo cáo](../MASTER_V6_FINAL_REPORT.md).
