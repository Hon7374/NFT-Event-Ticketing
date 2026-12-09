# Quyết toán khi sự kiện không diễn ra

**FINANCIAL POLICY DECISION REQUIRED.** V2 cho Organizer hủy trước lúc mở check-in. Buyer hiện sở hữu vé có thể yêu cầu hoàn giá mua khi sự kiện đã hủy. Sau `eventEnd`, bất kỳ địa chỉ nào cũng có thể gọi finalize và chỉ Organizer được rút phần đã quyết toán. Thời gian trên chain chứng minh đã qua hạn. Nó không xác nhận sự kiện ngoài đời đã diễn ra hay người tham dự đã nhận đủ dịch vụ.

| Phương án | Quyền quyết định | Rủi ro và điều kiện |
| --- | --- | --- |
| Theo thời gian | Bộ quy tắc V2 hiện tại | Organizer có thể được thanh toán dù sự kiện thực tế bị bỏ. Công bố điều này trước khi mua. |
| Trì hoãn quyết toán | Thời gian chờ cố định | Thêm thời gian phát hiện sự cố. Cần cơ chế xử lý sự cố trong khoảng chờ để bảo vệ Buyer. |
| Cửa sổ tranh chấp | Buyer đủ điều kiện và cơ chế xử lý được duyệt | Cần chặn spam, khóa đúng phần escrow liên quan và có mốc kết thúc để tránh giữ tiền vô hạn. |
| Trọng tài multisig | Ngưỡng phê duyệt của các bên độc lập | Có thể xử lý bằng chứng ngoài chain. Cần quyền giới hạn theo event, chống thông đồng, công khai quyết định và quy trình thay khóa ký. |
| Hoàn một phần | Quy tắc hoặc trọng tài được duyệt | Cần công thức, làm tròn, cutoff quyền sở hữu và giới hạn tổng tiền hoàn trong escrow của event. |
| Xác nhận hoàn thành | Bên xác nhận và ngưỡng đã được duyệt | Cần xử lý attestation bị thiếu, gian lận hoặc bị chậm, với đường thoát hữu hạn cho Buyer và Organizer. |

Các quyết định cần phê duyệt gồm chủ thể được nộp khiếu nại, deadline, bằng chứng, ngưỡng trọng tài, tỷ lệ hoàn và cách giải ngân khi hết hạn. Phương án được duyệt cần giữ accounting theo từng event, ngăn hoàn trùng và hạn chế payout theo đối tượng nhận hợp lệ. Nghiệm thu cần các ca Organizer bỏ sự kiện, Buyer khiếu nại giả, nhiều bên thông đồng, mất khóa hoặc oracle ngừng hoạt động, đơn đồng thời và hết hạn xử lý.

V6.1 giữ nguyên cửa sổ hủy, quyền Buyer nhận hoàn và quyền Organizer quyết toán V2. Việc sửa callback mint chỉ thay thứ tự ghi nhận sở hữu trong cùng giao dịch.
