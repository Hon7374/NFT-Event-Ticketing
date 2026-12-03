# Chạy backup định kỳ V6.2 trên bản sao

Job tái sử dụng backup snapshot của MongoDB replica set. Đặt spool trên volume dành riêng, mount key ở một đường dẫn khác và cấu hình deployment scope trước khi chạy.

```powershell
$env:NFTICKET_BACKUP_KEY_FILE = 'D:\mounted-secrets\backup-key-b'
$env:NFTICKET_BACKUP_KEY_ID = 'key-b'
node --import tsx scripts/backup-job.ts D:\NFTicket-Backup-Spool '<deployment-scope>' 86400
```

Bỏ đối số giây để chạy một lần. Bộ hẹn giờ đợi sau mỗi lần chạy. Một file lock độc quyền ngăn hai job dùng cùng spool. Nếu process bị dừng đột ngột, đối chiếu PID trước khi xử lý lock còn lại. Job thử tối đa ba lần và ghi log JSON theo kết quả. Chỉ snapshot qua giải mã xác thực, checksum và scope mới được chuyển từ thư mục pending sang thư mục verified.

Đề xuất retention giữ snapshot mới nhất, một bản mỗi ngày trong 7 ngày UTC, một bản mỗi tuần trong 4 tuần UTC và một bản mỗi tháng trong 3 tháng UTC. Job xuất danh sách hết hạn để vận hành xét duyệt. Các bản cũ và bản lỗi cần được xử lý theo chính sách lưu trữ của môi trường.

Đổi `NFTICKET_BACKUP_KEY_ID` và mount file key mới khi khởi động lại job. Manifest của mỗi bản ghi key ID để người phục hồi chọn key phù hợp. Giữ key cũ khi còn snapshot cần phục hồi. Key ID là metadata định tuyến khóa, còn tính toàn vẹn của snapshot dựa trên AES-GCM và checksum.

Sử dụng `NFTICKET_RECOVERY_BACKUP_JOB=1` với `scripts/v6-recovery-drill.ts` để thử hai key giả trên bản sao. Lần thử bao gồm khóa sai, checksum lỗi, overlap và retention tại thời gian mô phỏng. Cần nghiệm thu lịch chạy định kỳ, lưu trữ ngoài máy, cảnh báo và quy trình retirement key trên hạ tầng đích.

Job mặc định chỉ đưa ra kế hoạch retention. `NFTICKET_BACKUP_RETENTION=quarantine` yêu cầu xác minh hash của các snapshot đã công bố và chuyển bản đủ điều kiện sang thư mục `.expired-<id>`, giữ ít nhất hai bản gần nhất nếu có. Bản cách ly vẫn có thể được phục hồi bằng key của snapshot.

Dùng `node --import tsx scripts/backup-job.ts --recover-lock <đường-dẫn-spool-tuyệt-đối>` từ máy đã chạy job. Lệnh khóa riêng thao tác recovery, chỉ chuyển lock sang hồ sơ stale khi hệ điều hành xác nhận PID đã chết, và từ chối marker của máy khác hoặc marker lỗi. PID bị tái sử dụng có thể khiến recovery từ chối. Spool này dùng trên một máy với filesystem local, không dùng làm lock phân tán.
