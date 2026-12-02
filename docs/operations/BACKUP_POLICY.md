# Chính sách sao lưu

Drill local V6.1 nhận `NFTICKET_RECOVERY_RECORDS` từ 1 đến 10.000 và thư mục đầu ra mới qua `npm run test:recovery -- <thu-muc-moi>`. Drill đối chiếu toàn bộ metadata, replay giao dịch hoàn tiền và kiểm từ chối khóa sai. [Kết quả 10.000 bản ghi](../evidence/master-v6.1/recovery-10000.json)

Sao lưu metadata đúng scope bằng snapshot transaction MongoDB trên replica set. Tệp hiện giữ tối đa 10.000 bản ghi và 64 MiB sau mã hóa. Manifest deployment chỉ chứa các trường công khai. AES-256-GCM xác thực payload và header. Kiểm SHA-256 từ sidecar trước khi giải mã. Chỉ sao lưu vào thư mục riêng với quyền của operator. Lưu khóa trong kho bí mật riêng và giữ phiên bản khóa đủ lâu để mở các backup còn hạn.

Projection giao dịch, check-in và cursor được xây dựng lại từ RPC. Session và nonce hết hạn theo chính sách vận hành và nằm ngoài snapshot. Mất dữ liệu trên mạng công khai cần xử lý ở cấp RPC hoặc blockchain. Backup metadata chỉ tái lập dữ liệu ngoài chuỗi đi kèm.

Mục tiêu thiết kế là một bản mỗi ngày, RPO metadata ≤ 24 giờ và RTO môi trường kiểm thử ≤ 30 phút. Áp dụng vòng đời lưu trữ 30 bản ngày và 12 bản tháng tại kho đích khi staging/production đã được cấp. Đặt lịch kiểm SHA và diễn tập restore. Chính sách định kỳ phụ thuộc môi trường vận hành thực tế.
