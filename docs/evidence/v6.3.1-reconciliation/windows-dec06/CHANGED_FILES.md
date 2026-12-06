# V6.3.1 · Đối chiếu lại trên Windows

- `apps/web/src/pages/Admin.tsx` so sánh địa chỉ ví bất kể hoa/thường để Admin là chủ sự kiện có thể mở Quản lý. Luồng V2 xác nhận lại hai kịch bản tài chính qua cùng giao diện.
- `apps/web/src/styles.css` gỡ grid area không còn trong layout để nội dung và booking nằm cùng hàng trên desktop, xếp dọc trên mobile. Khung ảnh phủ đủ chiều cao. [Ảnh xác nhận mua vé sau khi sửa](purchase-layout/v4-buyer-purchase-success-viewport.png)

- `scripts/browser-test.ts` đi đúng các bước và trường bắt buộc của wizard, mở QR bằng nút trên thẻ vé hiện tại và giữ kiểm tra focus khi dữ liệu cập nhật.
- `scripts/browser-financial.ts` hỗ trợ cổng test riêng, thư mục build riêng và tập trung ảnh vào thông báo giao dịch cùng vùng mua vé.
- `scripts/capture-v631-review-live.ts` lưu ảnh vào thư mục được chọn, kiểm lỗi API theo URL và chụp trang chi tiết có vùng mua vé.
- `scripts/seed-v631-review-demo.ts` và `scripts/verify-v631-review-deployment.ts` lưu minh chứng riêng cho lần chạy hiện tại. Verifier ghi SHA checkout và tên database cấu hình.
- `scripts/build-v631-ui-review-pdf.py` và `scripts/verify-v631-ui-review-pdf.py` nhận đường dẫn ảnh và PDF để tái lập báo cáo 22 trang.
- `docs/WORKSPACE_RECONCILIATION.md`, `docs/FUNCTIONAL_PARITY_V4.md` và `docs/UI_UX_FINAL_ACCEPTANCE_V6_3_1.md` ghi tình trạng hiện tại và dẫn tới bằng chứng.

[Git diff](workspace-reconciliation.patch) · [Deployment](deployment-verification-final.json) · [Regression raw logs](./) · [Runtime fingerprint](fingerprint-final.json)
