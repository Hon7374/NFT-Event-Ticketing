# Monitoring Profile V6.3.1

Compose cơ sở dùng image Grafana upstream đã ghim. Hồ sơ `monitoring` cũng có thể chạy với image Grafana vá Alpine đã quét, thông qua `infra/compose.monitoring-hardened.yml`. Overlay dùng image ID local đã kiểm chứng và không tự kéo image khác. Trên máy mới cần build từ `infra/Dockerfile.grafana`, quét và xác minh digest trước khi dùng overlay. Các image phụ của Compose và các phát hiện còn lại nằm trong báo cáo.

Status của backup được cập nhật nguyên tử tại `<spool>/.status.json`. Khi bật giám sát trên một sandbox, cấu hình `BACKUP_STATUS_FILE` của API tới file đó qua đường dẫn tuyệt đối và đọc riêng. Đặt `NFTICKET_RESTORE_STATUS_FILE` cho job restore và cho API đọc cùng file qua `RESTORE_STATUS_FILE`. API chỉ xuất trạng thái của đúng deployment scope. Cả hai nguồn có thể được mount read-only phía API.

Các alert tài chính dùng 5xx trong bước xác minh receipt. Từ chối nghiệp vụ 4xx và người dùng bấm từ chối trên ví không được tính là lỗi backend. Việc chỉ có SDK/ví thấy giao dịch bị từ chối cũng nằm ngoài bộ đếm này.

## Khôi phục quyền indexer

Mỗi deployment scope có tối đa một marker trong collection `indexer_writer_ownership`. Writer giữ marker trong suốt một lượt đồng bộ và xóa đúng marker của nó khi kết thúc. Writer khác chỉ đọc cursor canonical để đợi khi marker đang tồn tại. Marker còn sau khi crash cố ý chặn takeover tự động trên MongoDB standalone.

Dừng toàn bộ instance có thể ghi vào cùng database. Đối chiếu deployment scope và PID/container của các tiến trình đã dừng, rồi sao lưu collection marker và cursor. Chỉ gỡ marker đúng scope khi đã xác minh không có writer còn chạy hoặc pending operation. Khởi động một writer và kiểm tra cursor, log, projection rồi mới đưa reader vào phục vụ. Không dùng tuổi của marker để suy ra writer đã chết.
