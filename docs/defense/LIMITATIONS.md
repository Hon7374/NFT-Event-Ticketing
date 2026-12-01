# Giới hạn phải công bố

## V5.1 · QR ảnh và camera

Ảnh còn hạn có thể bị chia sẻ. Một ảnh có nhiều QR có thể cho kết quả một mã bất kỳ; chỉ trình một vé và đối chiếu token/event trước khi xác nhận. Timeout UI không dừng cưỡng bức tác vụ decode đã vào thư viện. Quyền camera do người dùng và hệ điều hành quyết định.


- QR còn hạn có thể được trình trước bởi người có bản chụp. Không xác minh danh tính người đứng ở cổng.
- Metadata nằm ngoài chain và cần backup riêng. Receipt không khôi phục ảnh hoặc mô tả đã mất.
- Tìm kiếm/lọc O(N), indexer single-writer, reorg sâu có thể phải tái dựng projection trong scope. Bộ đo local không dự báo số người dùng thật.
- Không có quy trình hoàn tiền, escrow hoặc khôi phục organizer. Phụ thuộc ví và RPC theo deployment.
- Gate bảo mật phụ thuộc audit đầy đủ. Thiết bị thật, hai người và mạng công khai chỉ được kết luận từ phiếu V5 và sidecar tương ứng.
