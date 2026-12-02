# Diễn tập backup và restore

1. Chọn deployment V2 hiện hành, RPC chính xác và MongoDB thử nghiệm dạng replica set. Cấp khóa 32 byte cho `NFTICKET_BACKUP_KEY_FILE` bằng mount chỉ đọc.
2. Chạy `npm run backup -- <file-vừa-tạo>` và lưu cùng `<file-vừa-tạo>.sha256`. Tách kho khóa khỏi kho file.
3. Chạy `npm run backup:verify -- <file> <scope>`. Thao tác xác thực checksum, scope và GCM. Khi lỗi, lấy snapshot từ kho khác và ghi vào biên bản.
4. Chọn URI loopback `NFTICKET_RESTORE_MONGO_URI` cùng database trống `nfticket_restore_<id>`. Chạy `npm run restore -- <file> nfticket_restore_<id>`. Script dừng trước khi ghi khi checksum hoặc scope sai.
5. Kiểm liên kết metadata, cursor, lịch sử refund, escrow và balance được đọc trực tiếp qua hợp đồng. Đối chiếu số lượng metadata trước/sau và tạo `SESSION_GENERATION` mới khi chuyển traffic.

`npm run test:recovery -- .local/recovery-<id>` tạo replica set và EVM cục bộ, chạy qua các CLI và ghi số đo. Khi restore không hoàn tất, lưu evidence rồi chọn một database thử nghiệm trống khác.
