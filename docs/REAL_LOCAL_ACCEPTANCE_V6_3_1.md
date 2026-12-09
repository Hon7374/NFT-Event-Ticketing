# NFTicket V6.3.1 · Nghiệm thu local

| ID | Kiểm thử | Kết quả |
|---|---|---|
| LIVE-01 | Đối chiếu deployment và Hardhat | Đúng V4, Safe 2/3 và instance trong manifest. Demo trả HTTP 200. |
| NET-01 | Guard loopback, chain ID và sai deployment | PASS trên fixture. |
| WALLET-01 | MetaMask Buyer #1 mua vé EPU Live Sessions | Người dùng xác nhận popup. Receipt status 1 ghi block 12, giá 0,005 ETH giả lập và owner NFT #2 khớp Buyer. |
| WALLET-02 | Ký đăng nhập | Người dùng đã báo thành công trong phiên V6.3. Kiểm thử tự động xác thực bằng signer sandbox riêng. |
| WALLET-03 | Ký QR EIP-712 trong popup MetaMask thật | REQUIRES USER INTERACTION. NFT #2 chỉ mở QR khi vào khung check-in của sự kiện. |
| CAMERA-01 | Mở webcam thật và đọc mã từ màn hình thứ hai | PASS. Chrome secure context, Acer 640×480. Bộ quét ứng dụng đọc đúng mã, dừng stream và lưu minh chứng dạng JSON. |
| CAMERA-02 | Vé V4 đã ký được đưa qua webcam | PARTIAL. Webcam mở được. Bài quét proof đã ký hết thời gian, chưa có receipt check-in qua camera thật. |
| LAN-01 | Laptop B dùng tài khoản Staff, cùng deployment và dữ liệu với Laptop A | REQUIRES SECOND DEVICE. Điện thoại đã dùng làm màn hình hiện QR. Chưa chạy Staff và ví qua laptop thứ hai. |

[Ví và quyền đã xem on-chain](evidence/v6.3.1-completion/live-baseline.json) · [Receipt MetaMask](evidence/v6.3.1-completion/live-metamask-purchase.json) · [Camera](evidence/v6.3.1-completion/physical-camera-second-screen.json)

Để nghiệm thu bằng laptop thứ hai, dùng cùng sandbox và tunnel nội bộ đã xác thực. Cổng web, RPC và API phía máy chạy vẫn nghe loopback khi dùng tunnel. Mở web bằng `localhost` trên laptop Staff để dùng secure context cho camera. Đối chiếu chain 31337, địa chỉ V4 và Staff thuộc đúng sự kiện trước khi xác nhận một lượt check-in. Đọc receipt và thử kiểm cùng vé lần nữa. Giữ MongoDB ở loopback.
