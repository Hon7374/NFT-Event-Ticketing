# Số đo khôi phục local

Diễn tập với MongoDB 8.0.17 replica set một node và Hardhat 31337 cô lập. Snapshot chứa một metadata. Khôi phục và replay mất **1.412 giây**, kết thúc tại cursor 5. Tuổi snapshot tại lần xác nhận là **12.058 giây**. Một metadata ghi sau snapshot tồn tại ở source và nằm ngoài lần restore. Recovery dùng database mới và không tạo session.

Indexer tái tạo 10 log, gồm một hủy và một hoàn tiền, liên kết metadata với event, kiểm nghĩa vụ với balance. Các ca sai checksum, sai scope và ghi lại vào database đã có collection từ chối. Kết quả vận hành thực còn phụ thuộc khối lượng metadata, độ dài lịch sử, RPC và độ trễ dịch vụ. [Kết quả raw](../evidence/master-v6/recovery/verified-restore.json).
