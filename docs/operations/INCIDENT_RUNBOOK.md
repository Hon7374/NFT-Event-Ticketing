# Sự cố staging

Với cảnh báo CPU V6.1, đối chiếu số request đang xử lý, p95, lỗi RPC và thời điểm bắt đầu tải. Khi listing nhận `CHAIN_CHANGED`, thử lại sau khi head ổn định rồi đối chiếu cursor của indexer. [Capacity](../performance/CAPACITY_ANALYSIS.md)

1. Kiểm `/api/live` rồi `/api/health` và log theo request ID.
2. Xem MongoDB connectivity, chain readiness và khoảng cách giữa head và cursor. So deployment receipt với manifest và chain ID.
3. Khi dữ liệu MongoDB khả dụng, chạy một lần đồng bộ và kiểm cursor. Khi dữ liệu mất, chạy diễn tập restore vào môi trường cô lập.
4. Nếu phát hiện sai lệch ký quỹ, tạm ngừng luồng giao dịch qua giao diện và báo owner dự án. Đối chiếu balance, `totalLiability` và các event thuộc deployment. Chỉ ví có quyền trên chain ký giao dịch cần thiết.

Sau recovery, xác minh API và alert ổn định, ghi thời gian khởi phát, thời gian khôi phục và người trực vận hành.
