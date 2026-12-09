# Kiểm ổn định theo thời gian V2

Lượt soak chạy 32 phút 39 giây theo đồng hồ của harness, workload danh sách trên 10 event, mục tiêu 1 request mỗi giây. Thu được 1,072 mẫu. p95 là 269 ms và có một HTTP 503 sau khoảng 13.4 giây. Mẫu đầu đo RSS khoảng 307 MB, mẫu cuối khoảng 300 MB.

Khoảng thời gian giữa mẫu cuối và thời điểm kết thúc lớn, nên kết quả không chứng minh tải liên tục ở tốc độ mục tiêu suốt 30 phút. Dữ liệu hiện có chỉ hỗ trợ nhận xét trong các đoạn đã lấy mẫu và ghi nhận lỗi 503 để điều tra. [Mẫu và RAM](../evidence/master-v6/performance-soak/load-soak.json).
