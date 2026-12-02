# Kịch bản demo NFTicket trong 10–15 phút

Trong demo V6.1, chuẩn bị sale window cho hai event. Hủy event thứ nhất trước lúc mở check-in, hoàn tiền cho Buyer, rồi kiểm tổng escrow. Dùng event thứ hai để thử quyết toán sau `eventEnd` và rút đúng doanh thu. [Môi trường demo cô lập](DEMO_README.md)

V6 trình diễn hai event độc lập. Hủy event thứ nhất khi chưa mở check-in, xem QR hết quyền và hoàn đúng giá gốc cho chủ vé. Quyết toán event thứ hai sau khi hết `eventEnd`, rồi rút doanh thu và đối chiếu receipt. Dùng chain 31337 trên môi trường thử nghiệm riêng.

## V5.1 · QR ảnh và camera

Dành một lượt cho tải PNG và nhập chính file vừa tải; chờ receipt rồi nhập lại để minh họa vé đã dùng. Với camera, ghi riêng thiết bị thật và tình trạng cấp quyền.


Chuẩn bị trước: dùng một phiên Mongo/Hardhat/API/web mới, database demo riêng, deployment khớp và Hardhat 31337 trên đúng máy sẽ chạy MetaMask. Chạy `npm run demo:check` rồi `npm run demo` trước khi trình diễn. Ba ví test local riêng Admin #0, Buyer #1, Staff #2; camera thật và điện thoại hiển thị QR nếu trình diễn camera. Không restart node giữa buổi. Không dùng lịch sự kiện cố định của phiên trước. Các bước cài đặt đầy đủ nằm ở [hướng dẫn chạy gói DEMO](DEMO_README.md).

| Phút | Người thực hiện | Thao tác / bằng chứng |
| --- | --- | --- |
| 0–2 | Admin | Giới thiệu React/API/Mongo/contract; kết nối MetaMask 31337, ký đăng nhập; mở quản trị |
| 2–4 | Admin | Tạo event: đang mở bán, saleEnd < eventStart, eventStart trong 30–45 phút tới, eventEnd sau đó; giá ETH test, supply nhỏ. Chờ receipt và publish metadata; lưu tx hash |
| 4–5 | Admin | Cấp Staff #2 cho đúng event; đợi receipt. Thống kê/lịch sử nằm trong trang Quản trị, không có route riêng giả |
| 5–7 | Buyer | Đổi account, xem chi tiết, mua 1 vé, xác nhận MetaMask, chờ receipt; kiểm tra Transfer từ zero/ownerOf và Vé của tôi |
| 7–9 | Buyer | Tạo QR EIP-712 90 giây; nhấn nhanh nhiều lần khi pending chỉ có một yêu cầu ký; thử reject rồi tạo lại. Không công khai JSON đang còn hạn |
| 9–11 | Staff | Đăng nhập Staff, chọn event, cho phép camera, quét điện thoại; API verify chưa tiêu vé; xác nhận giao dịch check-in và đợi receipt |
| 11–12 | Staff | Quét lại vé used phải bị từ chối; không có giao dịch thành công lần hai |
| 12–14 | Admin | Đối chiếu sold/revenue/checkedIn với chain/logs; xem lịch sử; rút doanh thu về ví test, lưu receipt |
| 14–15 | Cả nhóm | Trình bày nonce/domain/replay, giới hạn QR bị sao chép trong TTL và metadata tập trung; nêu mục human signoff nếu chưa thực hiện |

Admission mở từ 1 giờ trước eventStart đến eventEnd nên lịch trên cho phép mua và check-in ngay. Không sửa timestamp Mongo hoặc proof để ép thành công. Gặp pending: chờ ví/receipt, không bấm mua lại. Reject: chưa có giao dịch, có thể thử lại. Revert: ghi thông báo/tx hash, xác minh owner/nonce/giờ bán/quyền hiện tại.

Để hai người cùng check-in một vé: [HUMAN_SIGNOFF](HUMAN_SIGNOFF.md). Kết quả tự động race không thay cho hai người. Minh chứng demo mới cần ghi phiên/người/mạng/contract/tx/screenshot; không ghi seed, khóa, mật khẩu hoặc cookie. Screenshot QR cần che proof còn hạn.
