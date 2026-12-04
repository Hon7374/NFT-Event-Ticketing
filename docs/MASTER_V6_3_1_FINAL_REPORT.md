# NFTicket V6.3.1 · Bàn giao đồ án

**Ứng viên sandbox.** Sửa trực tiếp V6.3 trên ổ D. Runtime giữ deployment Hardhat V4 đang dùng.

- Xóa dải vàng thường trực dưới header. Khu mua vé ghi ETH giả lập và cảnh báo vẫn xuất hiện khi ví sai mạng. [Nghiệm thu local](REAL_LOCAL_ACCEPTANCE_V6_3_1.md)
- V4 là cấu hình mặc định. Backend giới hạn RPC loopback và kiểm tra Hardhat non-fork, genesis, receipt, instance, bytecode và Safe singleton. Web xác minh deployment trước khi ký. [Demo](DEMO_V6_3.md)
- Startup kiểm tra port, health và manifest. Admin cấp hoặc thu hồi Organizer. Safe owner xem danh sách hồ sơ theo sự kiện. [Tiến độ](MASTER_V6_3_1_TASKS.md) · [Governance](architecture/FINANCIAL_GOVERNANCE_V6_3.md)
- Browser V4 đã kiểm tra cấp/thu hồi Organizer qua receipt, mua vé, bằng chứng ảnh riêng, Safe 2/3 và hoàn một phần. API regression cũng kiểm tra người ngoài không đọc được hồ sơ Safe, và khôi phục evidence từ backup mã hóa. [Browser V4](evidence/master-v6.3.1/browser-v4-ui.log)

## Gate A–P

| Gate | Tình trạng |
|---|---|
| A | PARTIAL. Các override và npm audit theo evidence. |
| B | Theo scan của sidecar. |
| C | V4 Solidity giữ nguyên. Kiểm thử contract và bảo vệ danh tính theo ledger. |
| D | PARTIAL. Khôi phục evidence V4 local đạt. Off-host còn mở. |
| E | PARTIAL. Có baseline cảnh báo escrow/timeout. Các alert tài chính và backup còn cần xác minh. |
| F | PARTIAL. Giữ SLO p95 ≤ 1.000 ms. Tải ghi và nhiều replica chưa đạt nghiệm thu. |
| G | Theo kết quả Slither, Foundry, Halmos và phạm vi đã chạy. |
| H | Theo source regression và browser từ archive. |
| I | Theo CRC, manifest, checksum và clean run. |
| J | BLOCKED. Popup MetaMask thật, camera vật lý và LAN trên thiết bị thứ hai. |
| K | OUT OF SCOPE. Kiểm toán độc lập chuyên nghiệp. |
| L | PARTIAL. Runtime local sẵn sàng, diễn tập hạ tầng còn mở. |
| M | PARTIAL. V4 vận hành với chính sách thử nghiệm, kiểm theo E2E. |
| N | PARTIAL. Build theo sidecar, CI remote chưa chạy. |
| O | HOLD đến khi đúng stack đạt zero High/Critical. |
| P | PARTIAL. Cần fencing, reorg phân tán và nhiều writer. |

[Đối chiếu 15 mục phản biện và rubric](LECTURER_REVIEW_REMEDIATION_V6_3_1.md)
