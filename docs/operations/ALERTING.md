# Cảnh báo staging

Drill V6.1 xác minh một lần API ngừng rồi khôi phục scrape bằng webhook nội bộ. Các kênh nhận thông báo và tài khoản Grafana của staging cần nghiệm thu tại môi trường đích. [Cách chạy drill](MONITORING.md)

Prometheus đánh giá availability, MongoDB, chain identity, backlog, p95, lỗi 5xx và RSS. Alertmanager nhóm theo loại và severity. Webhook loopback nội bộ ghi tên và trạng thái `firing` hoặc `resolved`. Grafana dùng Prometheus làm datasource và lắng nghe trên localhost khi bật profile monitoring.

Chạy diễn tập bằng cách dừng lần lượt API, MongoDB và RPC trong staging. Đo thời điểm kích hoạt và giải quyết khi khôi phục. Giữ mẫu scrape, rule evaluation, dashboard và log receiver với cùng timestamp. [Runbook](INCIDENT_RUNBOOK.md).
