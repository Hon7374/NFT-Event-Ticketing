# Chạy NFTicket trên máy cá nhân

## Demo V6 local

Khởi tạo EVM và MongoDB thử nghiệm riêng. Compile rồi chạy `npm run deploy:v2`. API chọn `CONTRACT_VERSION=2`. Tạo event có `eventStart` cách hiện tại hơn một giờ, mở bán và mua ticket, rồi hủy trong Organizer. Chuyển sang Buyer để claim đúng giá mua và xem lịch sử. Với event thứ hai, đợi hết `eventEnd` hoặc dùng thời gian EVM trong bài kiểm thử cô lập để demo quyết toán và rút. [Kịch bản và giới hạn](MASTER_V6_FINAL_REPORT.md).

V6.1 dùng cùng quy trình với một deployment V2 mới trên EVM cô lập. Đặt `CONTRACT_VERSION=2` trong `.env` và dùng `npm.cmd run deploy:v2` ở Terminal 3. Đường dẫn manifest mặc định là `.local/deployment-v2.json`. [Tình trạng nghiệm thu V6.1](MASTER_V6_1_FINAL_REPORT.md).

## V3 · Giới hạn mua và ảnh bìa tải lên

V3 thêm giới hạn số vé mua theo ví cho từng sự kiện. Organizer chọn số vé tối đa mỗi ví khi tạo sự kiện; hợp đồng kiểm tra giới hạn này cho cả các giao dịch mua sau đó. Đây là giới hạn theo địa chỉ ví, không xác minh danh tính ngoài đời.

Đặt `CONTRACT_VERSION=3`, chạy `npm.cmd run compile` rồi `npm.cmd run deploy:v3` trên Hardhat local. API mặc định đọc `.local/deployment-v3.json`. Ảnh bìa nhận PNG, JPEG hoặc WebP, tối đa 5 MiB; mặc định lưu tại `.local/uploads` và có thể đổi bằng `UPLOAD_DIR`.

## V5.1 · QR ảnh và camera

Buyer mở Vé của tôi → tạo mã → Tải ảnh QR (PNG). Staff chọn sự kiện → Chọn ảnh QR từ máy → Kiểm tra vé → Xác nhận check-in. Chuẩn bị màn hình Staff trước khi ký vì proof có hạn 90 giây. PNG, JPEG và WebP tĩnh tối đa 10 MiB, 24 triệu pixel, mỗi chiều tối đa 8192. Có thể quét camera hoặc dán JSON. Nếu ảnh hết hạn, ký và tải file mới.


NFTicket cho phép nhà tổ chức tạo sự kiện, người mua nhận vé ERC-721 và nhân viên quét QR để check-in. Thư mục `apps/web` chứa giao diện, `apps/api` chứa API và các thư mục `packages/contracts`, `packages/shared` chứa hợp đồng Solidity cùng ABI và kiểu dữ liệu dùng chung.

## Chuẩn bị

Giải nén ZIP, mở thư mục gốc vừa giải nén có `package.json`. Dùng Node.js 24 và npm. Các lệnh dưới đây dành cho PowerShell trên Windows. Trên macOS hoặc Linux, dùng `npm` ở chỗ ghi `npm.cmd` và `cp` ở chỗ ghi `Copy-Item`. Lần đầu cần mạng để tải thư viện, trình biên dịch Solidity và MongoDB.

Trong thư mục vừa giải nén, chạy ba lệnh sau một lần.

```powershell
npm.cmd ci
Copy-Item .env.example .env
npm.cmd run build
```

## Chạy phiên demo local

Mở các terminal trong cùng thư mục `NFTicket`. Các cổng mặc định là 27017 cho MongoDB, 8545 cho Hardhat, 4000 cho API và 5173 cho web.

1. **Terminal 1** — chạy `npm.cmd run mongo`. Chờ dòng `MongoDB thật` và giữ terminal mở. Nếu đã có MongoDB local tại cổng 27017, cấu hình `MONGODB_URI` trong `.env` đến một cơ sở dữ liệu riêng cho demo rồi dùng dịch vụ đó.
2. **Terminal 2** — chạy `npm.cmd run chain` rồi giữ terminal mở. Lệnh này khởi động Hardhat Local với chain ID `31337`. Dùng một phiên Hardhat riêng cho demo này.
3. **Terminal 3** — khi Hardhat sẵn sàng, chạy `npm.cmd run deploy`. Sau khi thấy `Deployed`, chạy `npm.cmd run dev` và giữ terminal mở để phục vụ API và web.
4. **Terminal 4** — chạy `npm.cmd run demo:check`. Khi thấy `READY`, chạy `npm.cmd run seed` để tạo ba sự kiện mẫu và cấp quyền check-in cho ví Staff.

Mở [trang NFTicket](http://localhost:5173). Có thể xem trạng thái dịch vụ ở [API health](http://localhost:4000/api/health).

## Thử mua vé và check-in

Trong MetaMask dành cho thử nghiệm, thêm mạng Hardhat Local với RPC `http://127.0.0.1:8545`, chain ID `31337` và đơn vị `ETH`. Để dùng đúng tài khoản, nhập các tài khoản local #0, #1, #2 mà Hardhat hiển thị ở terminal 2 vào ví thử nghiệm trên máy. Khóa của những tài khoản Hardhat này là khóa phát triển công khai, chỉ dùng với ETH local.

1. **Buyer #1** (`0x7099…79C8`) mua một vé **EPU Web3 Summit**, chờ giao dịch được xác nhận, mở **Vé của tôi** và ký tạo QR.
2. **Staff #2** (`0x3C44…93BC`) mở **Check-in**, xác thực ví và chọn cùng sự kiện. Bấm **Chọn ảnh QR từ máy** để mở PNG Buyer vừa tải. Cũng có thể quét bằng camera hoặc nhập JSON. Mã có hiệu lực khoảng 90 giây.
3. Bấm **Kiểm tra vé**, sau đó **Xác nhận check-in qua MetaMask**. Chờ giao dịch thành công và xem mã giao dịch trong lịch sử. **Admin #0** (`0xf39F…2266`) quản lý sự kiện ở mục **Tổ chức**.

Giữ Hardhat chạy suốt phiên thử vì blockchain local lưu trong bộ nhớ. Nếu đã có phiên demo đang sử dụng các cổng trên, hoàn tất phiên đó trước khi khởi động một phiên mới.

