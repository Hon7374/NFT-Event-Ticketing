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
4. **Terminal 4** — chạy `npm.cmd run demo:check`. Khi thấy `READY`, chạy `npm.cmd run seed` để tạo dữ liệu thử theo vai trò. Script tạo ba sự kiện thuộc Organizer #3, phân công Staff #2 cho **EPU Web3 Summit** và mua một vé Summit cho Buyer #1. Chạy lại lệnh để nhận diện các sự kiện và lượt mua đã có. Dùng `npm.cmd run seed -- --fresh` để tạo lượt demo mới khi lịch thử cũ đã hết.

Mở [trang NFTicket](http://localhost:5173). Có thể xem trạng thái dịch vụ ở [API health](http://localhost:4000/api/health).

## Thử giao diện theo vai trò

Trong MetaMask dành cho thử nghiệm, thêm mạng Hardhat Local với RPC `http://127.0.0.1:8545`, chain ID `31337` và đơn vị `ETH`. Nhập các tài khoản local #1 đến #5 mà Hardhat hiển thị ở terminal 2. Sau khi kết nối, bấm **Xác thực quyền** trên trang Khám phá để menu cập nhật theo ví. Script in địa chỉ đầy đủ của từng ví demo.

1. **Admin #5** mở **Quản trị** và cấp quyền Nhà tổ chức cho ví #4. Sau khi blockchain xác nhận, đối chiếu địa chỉ nhận, quyền đã cấp, ví cấp và mã giao dịch. Chuyển sang ví #4 và xác thực để thấy **Tổ chức** và **Tạo sự kiện**.
2. **Organizer #3** mở **Tổ chức** để xem ba sự kiện do ví mình tạo. Mở **Quản lý** của Summit để kiểm tra phân công Staff.
3. **Buyer #1** mở **Vé của tôi** và tạo QR cho vé Summit đã có. Có thể mua thêm vé Summit trong thời gian mở bán. Sự kiện **Learning Lab** hiển thị thời điểm mở bán thay cho nút mua trong giờ đầu của demo.
4. **Staff #2** mở **Check-in** và chọn Summit. Đọc QR bằng camera, ảnh PNG hoặc JSON của Buyer, bấm **Kiểm tra vé**, rồi **Xác nhận check-in qua MetaMask**. Sau khi giao dịch thành công, giao diện hiển thị mã giao dịch trong lịch sử và vé Buyer chuyển sang **Đã sử dụng**.

Giữ Hardhat chạy suốt phiên thử vì blockchain local lưu trong bộ nhớ. Nếu đã có phiên demo đang sử dụng các cổng trên, hoàn tất phiên đó trước khi khởi động một phiên mới.

