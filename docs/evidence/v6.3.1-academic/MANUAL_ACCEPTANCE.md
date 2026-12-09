# Nghiệm thu MetaMask và thiết bị

Trạng thái hiện tại: **Chờ nghiệm thu trên thiết bị** cho tiện ích MetaMask, Chrome MetaMask Side Panel, camera vật lý và điện thoại thứ hai. Các ảnh browser dùng Chromium với ví EIP-1193 do bộ kiểm thử điều khiển. Các receipt trong bộ đó là receipt V4 trên một Hardhat riêng. Màn hình ký của tiện ích MetaMask cần ảnh chụp từ thiết bị của người kiểm thử.

## Kết nối sandbox của buổi bảo vệ

- Ứng dụng [localhost:5173](http://localhost:5173/) và RPC `http://127.0.0.1:18545`. Mạng Hardhat Local có Chain ID `31337` và đơn vị ETH giả lập.
- Dùng tài khoản Hardhat đã nhập của chính người kiểm thử. Khi MetaMask hiển thị mạng 31337 khác, kiểm tra đúng địa chỉ RPC nêu trên trước khi xác nhận. Đối chiếu [bản ghi triển khai](live-deployment-verification.json) và [sáu sự kiện mẫu](live-demo-events.json).
- Quản trị #0 có địa chỉ `0xf39F…2266`, người mua #1 `0x7099…79C8`, nhân viên #2 `0x3C44…93BC`, nhà tổ chức #3 `0x90F7…b906`. Ba địa chỉ chủ Safe #6, #7 và #8 nằm trong bản ghi triển khai. Người kiểm thử chọn tài khoản trong MetaMask.
- Với mỗi bước ghi ví công khai, URL, kích thước viewport, ID sự kiện/vé, mã giao dịch, receipt, điều mong đợi và kết quả. Giữ bí mật khôi phục ví, khóa riêng và mã QR đang hiệu lực ngoài ảnh bàn giao.

## Luồng đại diện

| Vai trò | Trang và thao tác | Xác nhận |
| --- | --- | --- |
| Nhà tổ chức #3 | [/admin/events/create](http://localhost:5173/admin/events/create) → Kết nối ví → Xác thực ví → điền bốn bước → **Xác nhận trong ví**. Tạo một sự kiện dành riêng cho nghiệm thu, còn mở bán và có thời điểm vào cổng phù hợp với buổi thử. | Chụp màn hình MetaMask trước khi xác nhận. Ghi receipt tạo sự kiện, ID và ảnh kết quả trong ứng dụng. |
| Người mua #1 | `/events/<eventId>` → **Mua vé NFT** → xác nhận MetaMask. Mở `/my-tickets` → **Mở vé và tạo QR** → **Tạo mã QR check-in** → ký. | NFT xuất hiện đúng ví sau receipt. Kiểm tra thời gian hiệu lực, tải PNG và tạo QR mới. |
| Người mua #1 | Từ vé còn đủ điều kiện, bấm **Chuyển nhượng vé NFT**, nhập ví thử nghiệm thứ hai và xác nhận. | NFT xuất hiện trong ví nhận. Dùng một vé khác cho thử nghiệm check-in hoặc dùng ví nhận ký QR mới. |
| Nhà tổ chức #3 và nhân viên #2 | Nhà tổ chức vào `/admin/events` → **Quản lý** → cấp quyền trong **Nhân viên kiểm soát vé**. Nhân viên vào `/checkin`, chọn đúng sự kiện → **Bật camera quét QR** → cho phép camera. | Hiển thị QR đang hiệu lực trên thiết bị thứ hai, dùng camera thật quét, bấm **Kiểm tra vé** và **Xác nhận check-in qua MetaMask**. Ghi receipt, quét lại và chụp trạng thái từ chối. |
| Người mua #1 và trọng tài #6/#7 | Khi sự kiện đã kết thúc, chủ vé mở **Gửi khiếu nại**. Sau hạn nộp, hai trọng tài mở `/governance?case=<eventId>`, nhập cùng tỷ lệ và hash quyết định, mỗi người bấm **Duyệt trong Safe**. | Ghi hai receipt duyệt và hash đề xuất Safe. Khi đủ chữ ký, trọng tài bấm **Thực thi sau hai lượt duyệt** và ghi receipt thực thi riêng. |
| Người mua #1 và nhà tổ chức #3 | Người mua bấm **Yêu cầu hoàn tiền**. Nhà tổ chức vào tài chính sự kiện và bấm **Rút doanh thu về ví** khi có phần đủ điều kiện. | Đối chiếu khoản hoàn, số tiền còn được rút và receipt của hai thao tác. Dùng sandbox riêng nếu cần tiến thời gian để qua hạn. |

Để kiểm tra Side Panel, mở panel MetaMask trong Chrome khi trang vé và trang quét đang mở. Xác nhận banner đổi mạng chỉ xuất hiện khi sai mạng, modal QR còn nhìn được và nút ký/xác nhận không bị che. Để kiểm tra quyền camera, lần đầu từ chối rồi cấp quyền qua trình duyệt và thử lại. Nếu trình duyệt trên điện thoại thứ hai không truy cập ứng dụng cục bộ, dùng điện thoại đó để hiển thị QR đã tải trong thời hạn, và dùng máy đang chạy ứng dụng để quét.
