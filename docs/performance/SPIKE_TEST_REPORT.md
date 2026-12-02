# Kiểm spike V2

Sau warmup, hai đợt 100 worker đọc danh sách 10 event. p95 hai vòng 2,118 ms và 2,804 ms. Mỗi mẫu phản hồi thành công và probe recovery trả 200 trên cùng API. Đây là kết quả loopback với limiter mặc định và số lượng event nhỏ. [Dữ liệu](../evidence/master-v6/performance-v2/load-spike.json).
