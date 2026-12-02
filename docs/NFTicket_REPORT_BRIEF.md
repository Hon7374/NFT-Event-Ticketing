# Hồ sơ nguồn để viết báo cáo đề tài NFTicket

> Tải nguyên file này lên ChatGPT và dùng yêu cầu ở cuối file để nhờ viết báo cáo. Nội dung dưới đây tóm tắt dự án và trạng thái mã nguồn hiện tại; hãy phân biệt kết quả đã có bằng chứng với chức năng mới bổ sung.

## Yêu cầu dành cho người viết báo cáo

Hãy viết báo cáo đồ án bằng tiếng Việt, giọng văn học thuật vừa phải, dễ đọc và nhất quán. Tên đề tài: **Xây dựng hệ thống bán vé sự kiện ứng dụng NFT và Blockchain (NFTicket)**. Dựa trên thông tin trong hồ sơ này; không tự tạo số liệu, kết quả kiểm thử, phỏng vấn, khảo sát, ảnh chụp hoặc khẳng định đã triển khai production. Nếu thiếu thông tin như tên sinh viên, giảng viên, lớp, trường, thời gian thực hiện hoặc mẫu bìa, hãy để chỗ trống có nhãn để người dùng bổ sung.

Đề xuất cấu trúc báo cáo: bìa; lời cảm ơn; tóm tắt; mục lục; danh mục từ viết tắt; Chương 1 — giới thiệu và mục tiêu; Chương 2 — cơ sở lý thuyết và công nghệ; Chương 3 — phân tích yêu cầu, actor và quy trình; Chương 4 — kiến trúc, thiết kế dữ liệu và hợp đồng thông minh; Chương 5 — triển khai giao diện/API/blockchain; Chương 6 — kiểm thử và kết quả; Chương 7 — hạn chế, hướng phát triển; kết luận; tài liệu tham khảo; phụ lục hướng dẫn chạy demo. Đánh dấu rõ phần nào cần ảnh giao diện, sơ đồ hoặc thông tin cá nhân.

## 1. Tổng quan sản phẩm

NFTicket là ứng dụng web quản lý sự kiện và phát hành vé dưới dạng NFT ERC-721. Nhà tổ chức tạo sự kiện và cấu hình thời gian bán, giá vé, số lượng vé. Người tham dự mua vé bằng ví blockchain, xem vé sở hữu và tạo mã QR để vào cổng. Nhân viên check-in xác minh QR và gửi giao dịch xác nhận lượt vào. Blockchain lưu quyền sở hữu vé và các thao tác có giá trị; API phục vụ metadata, phiên đăng nhập, truy vấn và lập chỉ mục dữ liệu.

Mục tiêu chính:

- Thay vé giấy hoặc vé điện tử dễ sao chép bằng vé NFT có quyền sở hữu kiểm chứng được.
- Dùng ví blockchain làm phương thức đăng nhập và ký các giao dịch quan trọng.
- Tách quyền nhà tổ chức, người mua và nhân viên check-in.
- Hỗ trợ quy trình tạo sự kiện, bán vé, phát hành NFT, tạo QR, xác minh và check-in.
- Cung cấp môi trường Hardhat local để demo và phát triển mà không dùng tiền thật.

## 2. Actor và quyền hạn

| Actor | Trách nhiệm trong hệ thống | Ví demo local |
|---|---|---|
| Admin | Quản trị cấp cao, tài khoản triển khai hợp đồng | `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266` |
| Organizer | Tạo sự kiện, quản lý sự kiện của mình, phân quyền Staff | `0x90F79bf6EB2c4f870365E785982E1f101E93b906` |
| Buyer | Khám phá sự kiện, mua vé, xem NFT và tạo QR | `0x70997970C51812dc3A010C7d01b50e0d17dc79C8` |
| Staff | Xác minh mã QR và check-in cho sự kiện được cấp quyền | `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC` |

Các địa chỉ trên là tài khoản phát triển công khai của Hardhat, chỉ dùng với mạng thử nghiệm local. Không đưa private key vào báo cáo.

## 3. Chức năng nghiệp vụ

### Nhà tổ chức

- Kết nối và xác thực ví bằng chữ ký.
- Tạo sự kiện với tên, mô tả, thể loại, địa điểm, ảnh bìa, giá vé, số lượng vé, thời gian mở/đóng bán và thời gian sự kiện.
- Chọn giới hạn số vé mỗi ví trên contract V3.
- Tải ảnh bìa PNG, JPEG hoặc WebP, tối đa 5 MiB; cũng có thể nhập URL hoặc chọn ảnh mẫu.
- Xem sự kiện đang quản lý, doanh thu và trạng thái bán; cấp quyền nhân viên check-in.
- Với contract V2/V3 có luồng hủy sự kiện, hoàn tiền và quyết toán theo thời gian.

### Người mua

- Khám phá, tìm kiếm và xem chi tiết sự kiện.
- Mua một hoặc nhiều vé trong giới hạn của mỗi giao dịch và giới hạn của sự kiện.
- Nhận vé NFT ERC-721 sau khi giao dịch blockchain thành công.
- Xem vé của mình, ký tạo QR và tải QR dạng PNG.

### Nhân viên check-in

- Chọn sự kiện được cấp quyền.
- Quét QR bằng camera, tải ảnh QR hoặc nhập dữ liệu QR.
- Xác minh chữ ký và trạng thái vé; gửi giao dịch check-in.
- Proof QR có thời hạn ngắn (mặc định khoảng 90 giây ở ứng dụng); vé đã check-in không thể dùng lại.

## 4. Giới hạn mua vé V3

Phiên bản V3 bổ sung `maxPerWallet` cho từng sự kiện và bộ đếm mua `purchasedBy[eventId][buyer]` trên blockchain. Hợp đồng từ chối giao dịch nếu tổng số vé mà địa chỉ ví đã mua cho sự kiện cộng số lượng mới vượt giới hạn. Bộ đếm tính qua nhiều giao dịch, không chỉ số vé trong một lần mua. Một giao dịch vẫn bị giới hạn tối đa 10 vé. Sự kiện mẫu trong demo hiện đặt giới hạn 4 vé mỗi ví.

Đây là giới hạn theo địa chỉ ví, không xác minh danh tính con người. Một người có thể dùng nhiều ví khác nhau. Giới hạn không tự giảm khi vé được chuyển nhượng hoặc hoàn tiền; chính sách này tránh việc hoàn vé để mua lại nhiều lần.

V3 được phát hành thành contract mới để giữ tương thích với ABI và địa chỉ của V1/V2. Các sự kiện trên contract đã triển khai trước đó không tự nhận giới hạn mới; muốn dùng giới hạn phải tạo deployment V3 và sự kiện mới.

## 5. Kiến trúc và công nghệ

Ứng dụng chia thành ba phần chính:

1. **Web client — `apps/web`:** React, TypeScript và Vite. Cung cấp trang khám phá/chi tiết sự kiện, trang quản trị, tạo sự kiện, vé của tôi và check-in. Giao dịch dùng MetaMask và thư viện ethers.
2. **API — `apps/api`:** Node.js, Express 5 và TypeScript. Xác thực chữ ký ví, phát hành session, lưu metadata sự kiện vào MongoDB, phục vụ metadata NFT, ảnh tải lên, lập chỉ mục log và cung cấp dữ liệu cho giao diện.
3. **Smart contracts và thư viện dùng chung — `packages/contracts`, `packages/shared`:** Solidity 0.8.28, Hardhat và OpenZeppelin. Contract quản lý vai trò, vòng đời sự kiện, vé ERC-721, mua vé, check-in, hoàn tiền và quyết toán. Shared package chứa ABI, kiểu dữ liệu và validation schemas dùng chung giữa API/web.

Luồng dữ liệu khi tạo sự kiện: Organizer xác thực ví → API lưu metadata nháp → web gửi giao dịch `createEvent` từ MetaMask → API đối chiếu receipt và log `EventCreated` → sự kiện được công bố và lập chỉ mục. Ảnh tải lên được API lưu trong thư mục cấu hình; mặc định là `.local/uploads` (được Git bỏ qua), không lưu trực tiếp trên blockchain.

Luồng mua vé: Buyer chọn số lượng → web tính tổng tiền → contract xác minh lịch bán, nguồn cung, số tiền và giới hạn ví → contract mint NFT và ghi nhận log → API/indexer cập nhật dữ liệu hiển thị.

## 6. Bảo mật và nguyên tắc thiết kế đã có

- Quyền Organizer và Staff được kiểm tra theo sự kiện trong contract/API.
- Giao dịch mua và check-in là thao tác có chữ ký ví; API xác minh thông điệp đăng nhập và session.
- Trạng thái vé, nguồn cung và giới hạn mua có thẩm quyền cuối cùng ở contract, không dựa riêng vào validation của giao diện.
- Check-in dùng chữ ký EIP-712, nonce và deadline; việc chuyển NFT làm mất hiệu lực proof cũ qua nonce.
- Các hành động tài chính của V2, như escrow, hủy/hoàn tiền và quyết toán, cần đọc theo đúng phiên bản contract.
- Upload ảnh giới hạn MIME/định dạng raster PNG/JPEG/WebP, dung lượng 5 MiB, tên file do server sinh và giới hạn tần suất upload.

Không mô tả hệ thống là đã kiểm toán độc lập hoặc sẵn sàng production. Hồ sơ V6.1 hiện ghi trạng thái production là **HOLD**, với các mục còn cần quyết định/nghiệm thu như toolchain, hạ tầng staging, chính sách tài chính, kiểm toán bên ngoài và vận hành. Bằng chứng audit/kiểm thử V6.1 có trước thay đổi V3; không gán các kết quả đó cho V3.

## 7. Môi trường demo và trạng thái hiện tại

- Web: `http://localhost:5173`
- API health: `http://localhost:4000/api/health`
- RPC local: `http://127.0.0.1:8545`
- Chain ID: `31337` (Hardhat local, ETH thử nghiệm)
- Contract demo hiện tại: NFTicket V3 tại `0x5FbDB2315678afecb367f032d93F642f64180aa3`
- Sự kiện demo: “NFTicket Demo - Mua vé và check-in” và “NFTicket Demo - Hủy và hoàn tiền”.
- Bốn ví demo tương ứng Admin, Buyer, Staff, Organizer được nhập trong MetaMask; tên ví đã đặt theo actor.
- Ảnh tải lên lưu mặc định tại `.local/uploads`; dùng `UPLOAD_DIR` để trỏ đến thư mục lưu bền vững phù hợp môi trường triển khai.

Trong lần cập nhật gần nhất, `npm run typecheck` và `npm run build` chạy thành công; API local báo ready, contract version 3 và hai sự kiện mẫu trả về giới hạn 4 vé mỗi ví. Không chạy lại bộ test tự động cho phần V3/ảnh trong lần cập nhật này. Báo cáo cần mô tả trung thực mức kiểm chứng đó, không tự suy ra test pass.

## 8. Tài liệu dự án để đối chiếu

- `docs/DEMO_README.md`: hướng dẫn chạy demo và quy trình mua vé/check-in.
- `docs/MASTER_V6_1_FINAL_REPORT.md`: phạm vi nghiệm thu, bằng chứng V6.1 và các gate còn HOLD.
- `packages/contracts/contracts/EventTicketNFTV3.sol`: quy tắc blockchain hiện tại, gồm giới hạn mua mỗi ví.
- `apps/web/src/pages/CreateEvent.tsx`, `apps/web/src/components/MetadataForm.tsx`: form tạo sự kiện và chọn/tải ảnh.
- `apps/api/src/controllers/uploads.ts`: xác thực và lưu ảnh tải lên.

Khi viết báo cáo, giải thích rõ V6.1 là baseline có bộ hồ sơ evidence riêng; V3 là phần mở rộng mới về giới hạn mua và tải ảnh. Không gộp trạng thái kiểm thử/audit của hai mốc thành một.
