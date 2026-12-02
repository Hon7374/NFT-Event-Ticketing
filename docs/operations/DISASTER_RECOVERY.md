# Phục hồi sự cố

| Sự cố | Nguồn phục hồi |
| --- | --- |
| Mất projection hoặc cursor | Replay log từ deployment block đúng scope |
| Mất MongoDB volume | Restore snapshot metadata vào database độc lập, sau đó replay |
| Mất RPC | Khôi phục cấp mạng hoặc đổi endpoint tương thích chain và identity deployment |
| Mất API instance | Khởi động phiên bản đã kiểm, có cùng manifest và secret mounts |
| Mất manifest | Lấy bản công khai đã lưu, đối chiếu receipt deployment |
| Mất EVM local | Tạo môi trường demo mới và ghi nhận scope mới |

Khi phục hồi thực tế, quản trị viên đối chiếu ownership, cursor và tổng nghĩa vụ với balance. API chỉ nên nhận traffic sau khi các bước đều qua. [Quy trình](RESTORE_RUNBOOK.md).
