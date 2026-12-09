# NFTicket V6.3 trên Hardhat Local

ETH và NFT trong demo là tài sản giả lập. Dùng một profile MetaMask riêng cho test và các địa chỉ Hardhat thử nghiệm.

## Chạy demo

Từ thư mục vừa giải nén sang ổ D, chạy `npm ci` và `npm run compile`. Dùng MongoDB local với một database riêng. Các lệnh PowerShell dưới đây đặt cấu hình cho từng cửa sổ terminal chạy demo.

Với V6.3.1, dùng `npm run start:local` để kiểm tra hoặc khởi động demo. Chỉ dùng `npm run start:local -- --seed` khi tạo sandbox mới. Nếu chain hiện tại và manifest khác nhau, giữ lại cả hai để đối chiếu trước khi chọn workspace mới.

```powershell
$env:CONTRACT_VERSION = '4'
$env:RPC_URL = 'http://127.0.0.1:8545'
$env:CHAIN_ID = '31337'
$env:MONGODB_URI = 'mongodb://127.0.0.1:27017/nfticket_v63_demo'
```

1. Khởi động Hardhat với `npm run chain`.
2. Từ cửa sổ thứ hai chạy `npm run deploy:v4`. Deployment và Safe 2/3 dùng manifest riêng `.local/deployment-v4.json`.
3. Chạy `npm run dev`, rồi chạy `npm run seed` từ cửa sổ khác có cấu hình trên.
4. Mở `http://localhost:5173`, kết nối MetaMask với chain ID 31337 và RPC `http://127.0.0.1:8545`.

| Tài khoản Hardhat | Vai trò |
|---|---|
| #1 | Buyer |
| #2 | Staff |
| #3 | Organizer |
| #5 | Admin |
| #6, #7, #8 | Ba tài khoản trọng tài Safe |

Khi đồng hồ chain bước vào cửa sổ khiếu nại, Buyer mở **Vé của tôi** và gửi nội dung hoặc đính kèm ảnh giả lập. Trong trang sự kiện, các trọng tài xem bằng chứng theo mã NFT. Hai trọng tài duyệt cùng tỷ lệ và hash quyết định tại cùng nonce của Safe. Khi đủ hai lượt duyệt, chạy quyết định và để Buyer nhận khoản hoàn trong **Vé của tôi**. Dùng bộ browser test trên SOURCE để mô phỏng thời điểm bằng EVM time advancement mà không cần chờ 72 giờ.
