# Kịch bản trình diễn

## V5.1 · QR ảnh và camera

Trong cả ba kịch bản, có thể thay bước camera bằng tải PNG → nhập ảnh → verify → ký giao dịch → đọc receipt → nhập lại đúng file. Thao tác này không nghiệm thu camera.


Chuẩn bị trước giờ bằng [demo local](../DEMO_README.md). Cấp quyền Staff cho đúng sự kiện, dùng Buyer và Staff ở hai profile test. Mở sẵn dashboard, màn hình ví và cách đọc receipt.

| Thời lượng | Thứ tự thao tác và điều cần cho hội đồng thấy |
|---|---|
| 5 phút | 0–1 giới thiệu event đã seed và Staff. 1–2 Buyer mua một vé, mở receipt mint. 2–3 xem token trong Vé của tôi, ký QR. 3–4 Staff verify rồi check-in. 4–5 quét lại và đối chiếu used, hash trong lịch sử. |
| 10 phút | 0–2 Organizer đăng nhập, tạo event và cấp staff. 2–5 mua, xem Transfer từ zero, kiểm owner và ký QR. 5–8 Staff check-in, thử dùng trùng. 8–10 đọc doanh thu/withdrawable và lịch sử. |
| 15 phút | 0–3 tạo event và cấp quyền. 3–6 mua hai vé, đọc tokenId và owner. 6–9 chuyển một NFT, thử QR cũ. 9–12 đưa vé còn lại qua cổng rồi quét lần hai. 12–14 đọc dashboard, rút doanh thu local và đối chiếu receipt. 14–15 phân biệt bằng chứng EVM, browser và hai người dùng thật. |

Khi transaction pending, trình bày hash và đợi. Nếu camera gặp lỗi, công bố lỗi trước khi trình diễn luồng nhập JSON. Đánh dấu riêng phần camera. Dùng [bảng xử lý lỗi](TROUBLESHOOTING.md).
