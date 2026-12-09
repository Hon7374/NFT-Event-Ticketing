# NFTicket V6.3.1 · Giới hạn học thuật

## Thiết kế và nguồn dữ liệu

| Thành phần | Lý do sử dụng và giới hạn |
|---|---|
| Blockchain | Trạng thái sở hữu vé, quyền theo hợp đồng, check-in và sổ nghĩa vụ có thể đối chiếu từ giao dịch và log. Hội đồng vẫn phải xác minh sự kiện và bằng chứng ngoài chuỗi. |
| ERC-721 | Mỗi vé có token ID và chủ sở hữu riêng. V4 giới hạn chuyển vé theo thời gian và trạng thái sự kiện. |
| Hardhat Local | Chain 31337 mô phỏng tài khoản, thời gian và giao dịch để diễn tập lặp lại trên máy. Dữ liệu và ETH chỉ có ý nghĩa trong đúng instance. |
| MongoDB | Lưu projection truy vấn, phiên, dữ liệu vận hành và bằng chứng riêng tư. API kiểm tra session, quyền và đối chiếu commitment trước khi đọc bằng chứng. |
| Indexer | Chuyển log đã ghi nhận thành dữ liệu danh sách, lịch sử và thống kê có thể phân trang. Projection có thể chậm hay cần tạo lại. Trạng thái hợp đồng và receipt theo chain vẫn là căn cứ cho sở hữu, quyền và tài chính. |
| Mức độ phi tập trung | Blockchain xác nhận trạng thái hợp đồng. API, MongoDB, RPC local và hội đồng xác minh sự kiện tạo các phụ thuộc tập trung trong bản demo. |

## Vé, QR và tài chính

- QR EIP-712 ràng buộc quyền sở hữu, event, chain, nonce và thời hạn. Ảnh QR vẫn sao chép được. Check-in yêu cầu Staff được gán sự kiện và giao dịch thành công. Khi hai giao dịch dùng cùng một vé, chỉ giao dịch hợp lệ đầu tiên có thể ghi nhận.
- Giới hạn mỗi ví dùng địa chỉ Ethereum. Một người có thể dùng nhiều ví. Chính sách giới hạn theo danh tính cần một cơ chế xác minh danh tính riêng.
- Escrow giữ tiền mua vé cho tới khi sự kiện đủ điều kiện quyết toán. Tỷ lệ hoàn được làm tròn xuống theo từng vé. Phần hoàn chưa được lĩnh vẫn là nghĩa vụ của hợp đồng.
- Safe dùng quorum 2/3 để phân xử. Giao dịch kiểm tra hội đồng và quyền tại thời điểm thực thi. Một khiếu nại hợp lệ có thể chặn rút doanh thu tới lúc có quyết định hoặc deadline. Khi hết deadline, fallback của V4 cho phép hoàn 100% và bảo vệ buyer khi hội đồng mất quorum, với chi phí doanh thu cho organizer.

## Kiểm thử, phục hồi và phạm vi vận hành

- Slither tìm mẫu tĩnh. Foundry chạy fuzz và invariant trên mẫu sinh. Halmos chứng minh trong phạm vi harness và giả thiết đã công bố. Các kết quả này cần đọc theo phạm vi từng phép đo.
- Benchmark localhost dùng số worker, dữ liệu, cấu hình và workload đã ghi trong log. Kết quả không suy ra số người dùng đồng thời tối đa hoặc đáp ứng của hệ thống qua LAN.
- Reset Hardhat làm mất lịch sử và state của instance đang chạy. Dù địa chỉ hợp đồng trùng nhau sau lần deploy mới, manifest và scope vẫn phân biệt từng instance.
- Backup ứng dụng có thể phục hồi dữ liệu đã sao lưu như bằng chứng mã hóa, với đúng khóa và quy trình restore. Projection có thể dựng lại từ log chain còn tồn tại. Backup MongoDB không tái tạo Hardhat state, NFT hay giao dịch đã mất.
- ETH giả lập và RPC loopback giới hạn kinh phí và phạm vi của đồ án. Bản V6.3.1 dùng cho demo và nghiệm thu học thuật trên Hardhat Local. Các gate về trình duyệt thật, thiết bị, image và vận hành phân tán được theo dõi riêng.

[Chi tiết quản trị tài chính](architecture/FINANCIAL_GOVERNANCE_V6_3.md) · [Chính sách backup](operations/BACKUP_POLICY.md) · [Nghiệm thu local](REAL_LOCAL_ACCEPTANCE_V6_3_1.md)

## So sánh chính sách quá hạn

V4 dùng một quyết định theo sự kiện và hoàn toàn bộ giá gốc khi hội đồng hết hạn. Phép thử có nhiều Buyer xác nhận cả vé chưa gửi khiếu nại cũng được mở entitlement hoàn. Một hồ sơ có thể khóa doanh thu trong thời gian chờ. Nếu người mua có mục đích trì hoãn, đây là chi phí kinh tế đối với Organizer. Bản đồ án giữ nguyên chính sách và minh họa rủi ro qua fixture riêng.

| Phương án | Điều kiện và đánh đổi |
|---|---|
| Timeout theo entitlement bị khiếu nại | Giảm phạm vi tiền bị giữ. Phải phân bổ chi phí, thời hạn và quyền claim từng vé. Sự kiện thực tế có thể ảnh hưởng cả những người chưa nộp hồ sơ. |
| Phân xử dự phòng | Có thêm đường ra khi quorum bế tắc. Cần quy tắc chọn hội đồng dự phòng, chống xung đột lợi ích và quy định khi hết hạn lần nữa. |
| Fallback được xác định trước | Buyer và Organizer biết thứ tự và tỷ lệ khi kết thúc. Quy tắc phải giải thích cách chia cho sự kiện có nhiều mức thiệt hại. |

Kiểm thử Halmos dùng giá cố định ở proof toàn dải tỷ lệ. Mô hình Foundry vận hành với court stub. Bài Safe thật chạy trên Hardhat để kiểm quyền, nonce, quorum và signer rotation. Bài đọc ổn định local không biểu diễn tải ghi phân tán hoặc giới hạn thiết bị thật.
