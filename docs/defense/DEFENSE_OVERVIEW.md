# Bảo vệ đồ án NFTicket

## V5.1 · QR ảnh và camera

Ảnh vé là phương thức chuyển proof giữa hai máy. Backend nhận dữ liệu proof để xác minh, frontend tự giải mã ảnh.


Ở cổng soát vé, hai nhân viên có thể đồng thời nhìn thấy cùng mã QR hợp lệ. NFTicket tách việc đọc trước của nhân viên khỏi quyết định tiêu vé do hợp đồng thực hiện. Người mua giữ vé ERC-721, ký proof có thời hạn. Nhân viên trả phí gửi giao dịch check-in. Nhà tổ chức tạo sự kiện, quản lý staff theo event và rút doanh thu.

React gọi API để tìm sự kiện, đọc metadata, đăng nhập và xem lịch sử. MetaMask ký giao dịch đi tới EVM. Indexer đọc log đã đủ confirmation để cập nhật MongoDB. Quyền sở hữu, số tiền và trạng thái dùng vé có thể kiểm độc lập dù dữ liệu mô tả phụ thuộc API. Khi bảo vệ, trình bày một receipt thật rồi lần từ log sang lịch sử trong giao diện.

Vòng local có 155 lượt ca theo suite/mode và ba lượt shutdown/restart. Đối chiếu scope device và rủi ro dependency trong [báo cáo V5](../MASTER_V5_FINAL_REPORT.md). Hướng phát triển có căn cứ là đo tải theo workload thực tế, kiểm metadata backup và hoàn tất kiểm thử trên thiết bị ở deployment dự kiến.
