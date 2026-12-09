# ADR — Quản trị tranh chấp NFTicket V6.2

Trạng thái: đề xuất cho prototype cô lập. `EventTicketNFTV3.sol` trong baseline đã là phiên bản giới hạn vé theo ví. Prototype tranh chấp cần tên artifact và địa chỉ riêng để tránh nhầm với V3 hiện hành.

## Chuyển trạng thái đề xuất

| Từ | Điều kiện và quyền gọi | Đến | Tác động tiền |
|---|---|---|---|
| Đang bán hoặc chờ sự kiện | Organizer hủy trong thời hạn của contract hiện hành | Đã hủy | Giữ đủ tiền cho các khoản hoàn theo từng vé |
| Kết thúc theo lịch | Đến thời điểm kết thúc | Cửa sổ khiếu nại | Tiếp tục giữ toàn bộ doanh thu |
| Cửa sổ khiếu nại | Chủ vé đủ điều kiện nộp trước hạn | Có tranh chấp | Khóa quyết toán cho sự kiện |
| Cửa sổ khiếu nại | Hết hạn, không có khiếu nại hợp lệ | Đã quyết toán | Organizer có thể rút doanh thu đủ điều kiện |
| Có tranh chấp | Hết cửa sổ nộp đơn và multisig phân xử trong thời hạn | Đã phân xử | Tách nghĩa vụ hoàn tiền khỏi doanh thu được rút |
| Có tranh chấp | Hết hạn phân xử | Fallback theo quyết định đã phê duyệt | Chưa chốt chính sách |
| Đã phân xử hoặc đã hủy | Người có quyền claim cho từng vé | Giữ trạng thái sự kiện | Giảm nghĩa vụ của sự kiện theo khoản hoàn thành công |

Thời điểm kết thúc theo lịch kích hoạt cửa sổ khiếu nại. Nó không xác nhận sự kiện ngoài đời đã diễn ra. Prototype đề xuất 72 giờ. Tại ranh giới, khiếu nại dùng khoảng nửa mở và quyết toán chỉ được xem xét từ deadline trở đi. Đơn hợp lệ đầu tiên mở tranh chấp cấp sự kiện. Mỗi vé chỉ đóng góp một đơn. Có thể phân xử sau khi hết cửa sổ để những người mua khác có cùng thời gian gửi bằng chứng.

## Quyền và kế toán

- Mô hình xem xét: cố định chủ sở hữu tài chính tại thời điểm kết thúc bằng khóa chuyển từ thời điểm đó, hoặc dùng checkpoint sở hữu theo từng vé để tiếp tục cho phép chuyển. Hai lựa chọn có tác động khác nhau tới tính chuyển nhượng. Approved operator chỉ có quyền quản lý ERC-721 theo approval, quyền khiếu nại/claim kiểm riêng.
- Đề xuất trọng tài 2/3 qua Safe, ba bên độc lập. Contract chỉ chấp nhận quyết định theo đúng event, trạng thái, nonce và deadline. Gọi từ Safe dùng xác thực địa chỉ; nếu triển khai chữ ký trực tiếp thì dữ liệu ký phải gắn chain ID, contract và nội dung quyết định. Quyền đổi signer của Safe cần quy trình vận hành và đánh giá rủi ro riêng.
- Một quyết định áp dụng tỷ lệ hoàn cấp sự kiện, tính đến 10.000 basis points. Với giá cố định mỗi vé, tiền hoàn một vé bằng `floor(price * bps / 10000)`. Nếu mọi vé đã bán đủ điều kiện, dự phòng bằng số vé đã bán nhân mức hoàn một vé; nếu chính sách loại vé đã dùng, duy trì số đếm đủ điều kiện khi check-in thay vì duyệt toàn bộ NFT khi phân xử. Dùng `mulDiv` để tránh tràn trung gian.
- Sổ cho mỗi event tách doanh thu được rút và nghĩa vụ hoàn. Tổng tiền trả và còn nợ không thể vượt tiền mua. Giao dịch claim xác định quyền hưởng, đánh dấu vé, giảm nghĩa vụ rồi mới trả tiền; khi chuyển thất bại, giao dịch revert và người có quyền vẫn claim lại được. Cấm claim lần hai và phân xử lần hai.
- Evidence chứa nội dung chi tiết lưu riêng với quyền truy cập. Trên chain chỉ cần ID, hash của bằng chứng đã chuẩn hóa và trạng thái. Hash xác nhận tính toàn vẹn, còn nội dung cần được bên phân xử đánh giá.

Khi mất quorum, trả toàn bộ cho Buyer có thể thưởng cho khiếu nại lạm dụng, còn trả doanh thu cho Organizer có thể làm Buyer mất khoản hoàn chính đáng. Cần chốt phương án timeout có giới hạn thời gian và xét cả trường hợp mất khóa. [Bảng quyết định](DISPUTE_POLICY_DECISION.md)

## Phạm vi của prototype local

Artifact `EventTicketDisputePrototype` chọn khóa chuyển từ lúc kết thúc. Mọi vé trả phí, kể cả vé đã check-in, có thể tham gia tranh chấp. Công thức làm tròn theo vé được dùng khi tính dự phòng, và phần còn lại của doanh thu thuộc Organizer trong prototype. Court bắt buộc là địa chỉ contract và chỉ có quyền gọi phân xử. Các giá trị timeout trong bài test là dữ liệu thử, không phải mặc định của chính sách chính thức. Chưa tích hợp ABI và deployment của prototype vào sản phẩm.
