# Các tệp thay đổi trong lượt nghiệm thu học thuật

| Phạm vi | Tệp chính | Nội dung |
| --- | --- | --- |
| Tài chính và quản lý | `apps/web/src/pages/Admin.tsx`, `apps/web/src/lib/financial.ts`, `apps/web/src/components/Layout.tsx` | Chỉ số wei, phân bổ doanh thu, điều kiện hành động, điều hướng theo vai trò |
| Trang chủ và vé | `apps/web/src/pages/Events.tsx`, `apps/web/src/pages/MyTickets.tsx`, `apps/web/src/styles.css`, `apps/web/public/images/concert-hero.webp` | Hero ảnh thật có giấy phép, thanh tìm kiếm, vé và QR thích ứng |
| Phân xử | `apps/web/src/pages/Court.tsx`, `apps/web/src/components/EventGovernance.tsx`, `apps/api/src/controllers/governance.ts` | Bảng hồ sơ, tiến trình duyệt, hash đề xuất Safe, chi tiết bằng chứng |
| Tạo sự kiện | `apps/web/src/pages/CreateEvent.tsx` | Kiểm tra thứ tự thời gian tại bước 2, giữ kiểm tra khi xác nhận |
| Sandbox và kiểm thử | `packages/contracts/scripts/deploy-v4.ts`, `scripts/seed-v631-review-demo.ts`, `scripts/verify-v631-review-deployment.ts`, `scripts/browser-financial.ts`, `scripts/browser-test.ts` | Manifest riêng và các ca xác minh mới |
| Tài liệu và PDF | `scripts/build-v631-ui-review-pdf.py`, `docs/UI_UX_FINAL_ACCEPTANCE_V6_3_1.md`, `docs/FUNCTIONAL_PARITY_V4.md` | Đối chiếu với baseline, mô tả kế toán, tiêu chí nghiệm thu và minh chứng bổ sung |

[workspace.patch](workspace.patch) là diff các tệp theo dõi được tính từ HEAD `5cccd59`. Patch gồm cả các thay đổi cục bộ được bảo tồn từ những lượt V6.3.1 trước. Ảnh bìa mới có [patch nhị phân](asset.patch). Mã nguồn và minh chứng đã xác minh có trong gói REVIEW. Các tệp ABI được compile đồng bộ, Git không ghi nhận thay đổi nội dung ABI. [Đối chiếu fingerprint](baseline-fingerprint-comparison.json) xác nhận source/ABI/bytecode hợp đồng, lõi tài chính và artifact Safe khớp baseline.
