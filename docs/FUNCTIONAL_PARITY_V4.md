# NFTicket V6.3.1 — V4 Functional Parity

## Phạm vi V6.3.1 nghiệm thu học thuật

Giao diện tài chính đọc cùng sáu số tiền V4 và các cờ hủy/quyết toán. Quyền ghi giao dịch, chữ ký QR, nonce, cửa sổ khiếu nại và logic toàn bộ/một phần/timeout giữ theo hợp đồng. API quorum bổ sung hash đề xuất tính từ Safe theo block đã đọc. Hash đó xác định đề xuất được duyệt, trong khi hash giao dịch duyệt và hash thực thi là các receipt riêng.

Các mốc bằng chứng mới gồm tạo sự kiện bốn bước, giao dịch tạo chờ xác nhận và được xác nhận, ví nhà tổ chức thứ hai, chuyển nhượng, quyền quét, QR di động và dashboard tài chính. Xem [đối chiếu UI/UX](UI_UX_FINAL_ACCEPTANCE_V6_3_1.md) và [biên bản triển khai](evidence/v6.3.1-academic/live-deployment-verification.json).



## Đối chiếu khi hoàn thiện UI

Workspace phân xử dùng API hồ sơ hiện có, quyền Safe owner theo sự kiện và cùng lệnh duyệt/thực thi. Tỷ lệ UI được chuyển thành basis points trước khi gọi hợp đồng. Ước tính hoàn từng vé làm tròn xuống ở wei rồi nhân số vé đã bán, đúng thứ tự trong hợp đồng. Quy trình check-in vẫn gửi cùng payload, nonce, deadline và chữ ký. Lần kiểm tra mới xóa kết quả UI trước đó và lịch sử xác nhận dựa trên receipt.

Các lượt có giao dịch chạy trên Hardhat và MongoDB cô lập. Báo cáo từ lượt V4 ghi riêng giá gốc, tỷ lệ, số tiền, dự phòng hoàn và mã giao dịch theo từng hồ sơ. Hợp đồng V4 và cấu hình Safe được đối chiếu theo [deployment trước thay đổi](evidence/v6.3.1-polish/baseline-deployment.json).

## Kiểm tra lại tại localhost

Ngày 06/12/2026, checkout `5cccd59` đã chạy stack V4 bằng Hardhat Local 31337 và cơ sở MongoDB riêng. Verifier kiểm receipt triển khai, bytecode, genesis, instance ID, phiên bản hợp đồng, danh sách owner Safe và ngưỡng 2/3. Sáu giao dịch tạo sự kiện được xác nhận và cả sáu metadata khớp scope qua API và MongoDB. [Deployment](evidence/v6.3.1-reconciliation/windows-dec06/deployment-verification-final.json) · [Dữ liệu demo](evidence/v6.3.1-reconciliation/windows-dec06/demo-events-v4.json).

Statuses below use the acceptance vocabulary. `VERIFIED` means the code path was exercised against a real local V4 contract/API/receipt or by the current contract/API suite. Browser wallet automation uses an injected local EIP-1193 bridge; this is not a claim that a real MetaMask extension was tested.

| Function | Status | Evidence / scope |
|---|---|---|
| Admin authorization and scoped management | VERIFIED | Admin #0 and an additional Admin account are checked on-chain; organizer grant/revoke requires confirmed receipts. V4 browser run and contract/API tests. |
| Independent Organizer authorization and workspace | VERIFIED | Organizer #3 is separately role-checked, creates events through the four-step UI, manages assigned events/staff, and sees only own events in organizer views. |
| Staff assignment and operational access | VERIFIED | Staff #2 is assigned by the organizer; authorized event selection and check-in work; route/QR access is denied without the role. |
| Arbitrator authorization and case workspace | VERIFIED | Arbitrator #6/#7 access is checked against Safe ownership. Case list, evidence access, proposals, single approval, quorum execution, and unauthorized 403 paths were exercised. |
| Event creation and metadata integrity | VERIFIED | Four-step wizard, metadata draft, actual V4 `EventCreated` receipts, API publish/index, and all six isolated demo events were verified. |
| NFT purchase and transaction states | VERIFIED | Pending UI precedes mint; success is shown only after the confirmed receipt. Purchase and refund states are reconciled against chain state. |
| Purchase limits and ticket capacity | VERIFIED | Contract tests verify cumulative wallet limits, exact payment, event capacity, and independent inventories. |
| NFT transfer | VERIFIED | Buyer transfers an eligible NFT; receipt `Transfer` ownership is confirmed; new owner can transfer it back. Ineligible transfer controls are hidden. |
| EIP-712 QR creation and download | VERIFIED | QR is signed for the V4 deployment, PNG download name/content path is exercised, and ticket proof is accepted by the assigned Staff account. Screenshot masks redact QR payloads. |
| QR verification and check-in concurrency | VERIFIED | Manual proof verification, pending transaction, confirmed check-in, duplicate rejection, and simultaneous-use protection were exercised against V4. |
| Physical camera and real MetaMask extension popup | IMPLEMENTED BUT NOT VERIFIED | The camera permission/error/manual fallback paths and injected EIP-1193 signing are covered. A physical camera device and actual extension popup were not used in this run. |
| Event cancellation, escrow, owner refund | VERIFIED | Cancellation/refund transactions and resulting event financial state are checked against V4. |
| Financial Governance and dispute submission | VERIFIED | V4 governance phase, dispute filing, deadlines, financial exposure, and claim eligibility are read from chain-backed API data. |
| Private evidence and evidence authorization | VERIFIED | Evidence submit/read, download link where present, and denial for non-Safe actors are exercised. Secret proof payloads are not embedded in screenshots. |
| Dispute history and decision proposal | VERIFIED | Event history and decision proposal fields are shown; decisions bind to the Safe nonce and V4 resolution call. |
| Safe 2-of-3, single approval, duplicate approval, unauthorized signer, replay protection | VERIFIED | One approval cannot execute, duplicate approval remains one unique signer, two distinct authorized owners reach quorum, unauthorized access is rejected, and a confirmed decision cannot be replayed. |
| Partial refund, full refund, and 0% denial | VERIFIED | V4 flows cover 30%, 100%, and 0% decisions and reconcile refund liability/claim/released revenue. |
| Timeout recovery | VERIFIED | The dispute timeout path is advanced on local chain and the resulting refund is claimed and reconciled. |
| Settlement, withdrawal, and financial reconciliation | VERIFIED | Gross, escrow/liability, refunded, withdrawable/withdrawn amounts and final contract balance reconcile before/after settlement and withdrawal. |
| Standalone participant-management screen | NOT SUPPORTED IN BASELINE | No personal-data participant-management feature was found in the baseline. Existing ticket ownership and permitted check-in records remain available in their existing workflows; no personal-information collection was added. |

## V4 browser matrix

The dedicated V4 browser harness uses a fresh non-forked Hardhat 31337 instance, the actual V4 contract and local Safe 2/3, API models, and confirmed EVM receipts. It runs against both Vite development server and Vite preview of the production web build. The manifest records actor, wallet, route, viewport, V4 deployment scope, expected state, and observed state for every capture.

Responsive sweeps cover 320, 375, 390, 430, 768, 1024, 1366, 1440, and 1920 CSS pixels for Visitor discovery/detail, Organizer dashboard/create/manage, Admin dashboard/events/transactions/organizer table, Buyer wallet/QR, Staff scanner, and Arbitrator cases/approval/quorum. The mobile Staff scanner is also captured at 390×844.

Primary records:

- [`browser-v4-final.stdout.log`](evidence/v6.3.1-reconciliation/regression/browser-v4-final.stdout.log)
- [`browser-v4-built.stdout.log`](evidence/v6.3.1-reconciliation/regression/browser-v4-built.stdout.log)
- [`screenshot-manifest.json`](evidence/v6.3.1-reconciliation/screenshots-v4/screenshot-manifest.json)
- [`financial-receipts.json`](evidence/v6.3.1-reconciliation/screenshots-v4/financial-receipts.json)
- [`V4 contract and API suite`](evidence/v6.3.1-reconciliation/regression/npm-test-final.stdout.log)

