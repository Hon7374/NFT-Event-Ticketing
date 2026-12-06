# NFTicket V6.3.1 · Final UI polish

| Phạm vi | Tệp chính |
| --- | --- |
| Staff, đọc QR và đặt lại kết quả xác minh | `apps/web/src/pages/Checkin.tsx`, `apps/web/src/styles.css` |
| Hồ sơ phân xử, tỷ lệ phần trăm, dự phòng hoàn và lượt duyệt | `apps/web/src/pages/Court.tsx`, `apps/web/src/components/EventGovernance.tsx` |
| Ví vé, phân loại theo trạng thái, hoàn một phần và toàn bộ | `apps/web/src/pages/MyTickets.tsx` |
| Quyền, bảng sự kiện và nghĩa vụ tài chính | `apps/web/src/pages/Admin.tsx` |
| Điều khoản vé và thông báo giao dịch thay thế | `apps/web/src/pages/EventDetail.tsx`, `apps/web/src/hooks/useTransaction.ts`, `apps/web/src/components/UI.tsx` |
| Kịch bản browser, thu thập và đối chiếu ảnh | `scripts/browser-financial.ts`, `scripts/browser-test.ts`, `scripts/build-v631-ui-review-pdf.py`, `scripts/verify-v631-ui-review-pdf.py` |

[Git diff của workspace](workspace-reconciliation.patch) · [Fingerprint](fingerprint-acceptance.json) · [Nguồn triển khai V4](baseline-deployment.json) · [Đối chiếu bằng chứng và regression](evidence-verification.json)
