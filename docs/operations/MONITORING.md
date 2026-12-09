# Giám sát NFTicket

V6.1 thêm ngưỡng CPU 1,2 core trong 10 phút cho quota staging 1,5 core. Có thể chạy drill Prometheus và Alertmanager qua loopback sau `npm run compile` bằng `node --import tsx scripts/v6-monitoring-drill.ts <prometheus> <alertmanager> <thu-muc-moi>`. Drill dùng MongoDB, EVM và API thử nghiệm, clock và ngưỡng cảnh báo theo config hiện hành. [Gate E](../MASTER_V6_1_FINAL_REPORT.md)

API phát Prometheus metrics qua `/metrics` khi cấu hình `METRICS_TOKEN_FILE` hoặc `METRICS_TOKEN`. Endpoint yêu cầu Bearer token và Nginx không định tuyến từ web. Metrics dùng nhãn hữu hạn theo HTTP status. Logs có request ID, severity và duration, với giá trị URL, cookie và dữ liệu QR nằm ngoài nội dung log. Schema MongoDB, trạng thái chain, cursor và số lần rebuild được quan sát qua API.

`infra/compose.staging.yml` có profile `monitoring` với Prometheus và Alertmanager. Alertmanager lưu trạng thái cảnh báo nội bộ. Cần cấu hình kênh và quyền nhận cảnh báo ở môi trường mục tiêu. [Threshold](../../infra/monitoring/alerts.yml) là ngưỡng gợi ý cho staging và cần được đối chiếu tải đo được.
