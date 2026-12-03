# Quyết định tài chính cần phê duyệt

Gate M: **FINANCIAL_POLICY_DECISION_REQUIRED**.

| Quyết định | Đề xuất hoặc phương án cần chọn |
|---|---|
| Cửa sổ khiếu nại | 72 giờ kể từ lúc sự kiện kết thúc theo lịch |
| Hạn phân xử | Hạn cố định kể từ cuối cửa sổ khiếu nại. Cần chốt số ngày |
| Ai được gửi và nhận tiền | Chủ vé đủ điều kiện, xem xét cả ví hợp đồng. Quyền operator không cấp quyền tài chính |
| Mốc chốt quyền và chuyển nhượng | Chọn khóa chuyển khi kết thúc hoặc checkpoint chủ sở hữu theo từng vé |
| Vé đã check-in | Chọn được khiếu nại/hoàn như vé khác hoặc giới hạn theo lý do tranh chấp |
| Trọng tài và ngưỡng | Safe 2/3 với ba bên độc lập. Cần chốt vai trò, quy trình xử lý xung đột lợi ích |
| Hoàn tiền | Cấp sự kiện, 0–10.000 bps, làm tròn xuống theo từng vé. Cần chốt cách xử lý phần lẻ và khoản chưa claim |
| Timeout | Chọn fallback định trước khi quorum thất bại. Cần đánh giá cân bằng quyền Buyer và Organizer |
| Khiếu nại quyết định phân xử | Cần chốt có cấp phúc tra hay quyết định có hiệu lực một lần |
| Đổi khóa và khẩn cấp | Cần chốt quản trị Safe, mất khóa, hạn chế quyền khẩn cấp và thời gian hiệu lực |
| Giải ngân | Sau hết hạn nộp đơn nếu không tranh chấp, hoặc sau quyết định/fallback hợp lệ. Giữ đủ dự phòng hoàn trước khi rút |

Các đề xuất ở đây dùng để xác định phạm vi prototype. Chỉ kết nối triển khai chính thức sau khi bảng này có quyết định được phê duyệt và implementation tương ứng qua nghiệm thu.
