# NFTicket V6.3.1 — UI/UX Final Acceptance

## Nghiệm thu học thuật ngày 06/12/2026

Bản demo tại `http://localhost:5173` dùng [deployment V4 dành riêng cho nghiệm thu](evidence/v6.3.1-academic/live-deployment-verification.json), Safe 2/3 và 6 sự kiện mẫu mới. Bộ ảnh và log của lượt tự động được chạy trên một Hardhat cô lập khác. Đối chiếu instance bằng manifest của từng bộ.

- **Tài chính:** tiền đang giữ lấy từ `escrow`, số có thể rút lấy từ `withdrawable`. Dự phòng còn lại bằng `refundLiability`, nằm trong escrow và đồng thời là nghĩa vụ hoàn chưa thanh toán. Tổng khoản hoàn được xác lập bằng tổng tiền đã hoàn và nghĩa vụ còn lại. Doanh thu còn lại cho nhà tổ chức bằng `escrow − refundLiability + withdrawable`. Dùng số nguyên wei và định dạng khi hiển thị.
- **Phân quyền:** quản trị xem hệ thống và quản lý quyền nhà tổ chức. Nhà tổ chức vào danh sách sự kiện của ví để quản lý bán vé, nhân viên, hoàn tiền và quyết toán. Các tài khoản Safe ký duyệt độc lập theo cùng hash và nonce.
- **Trải nghiệm:** ảnh nền trang chủ là ảnh minh họa, bìa sự kiện tiếp tục lấy từ metadata. Giao diện QR dùng canvas có quiet zone bốn module, đồng hồ đếm ngược, tải PNG và phần dữ liệu thu gọn. Form kiểm tra thứ tự thời gian từ bước 2 trước khi mở ví. [Ảnh Thomas Lamars](https://unsplash.com/es/fotos/multitud-de-conciertos-sosteniendo-luces-en-el-estadio-m00QXptqTFE) theo [Unsplash License](https://unsplash.com/license).
- **Thiết bị:** MetaMask thật, Side Panel, camera vật lý và điện thoại thứ hai đang chờ [nghiệm thu thủ công](evidence/v6.3.1-academic/MANUAL_ACCEPTANCE.md). Ảnh ký ví trong môi trường Playwright được ghi là automation.
- **Đối chiếu PDF:** bản 35 trang trong workspace được dùng làm baseline, với 35 fingerprint ảnh khác nhau. [Bản ghi baseline](evidence/v6.3.1-academic/baseline-pdf-review.json) lưu đường dẫn và SHA-256. Tệp có hậu tố `(2)` không xuất hiện trong các thư mục tệp đã gửi hoặc thư mục tải xuống được kiểm tra.

### Kết quả chạy trên mã nguồn hiện tại

| Kiểm tra | Kết quả |
| --- | --- |
| `npm run verify` | PASS. Compile, typecheck, lint, build, 71 contract tests, 55 API tests, 6 frontend tests. |
| `npm run test:browser` và `npm run test:browser:build` | PASS. Ký lại QR, tải PNG, từ chối sai mạng, quyền nhân viên, tranh chấp giữa hai giao dịch check-in, màn hình mobile/tablet và bàn phím. |
| `npm run test:browser:v4 -- --built` | PASS. Các ca A–G, kiểm tra tiền theo receipt, chuyển nhượng, Safe 2/3, năm biên tỷ lệ hoàn và hai nhà tổ chức độc lập. |
| `npm run test:release` | PASS. 7 kiểm tra release. |
| Chrome tại localhost | PASS cho bốn màn hình khách và đối chiếu bố cục chi tiết ở 9 độ rộng. PASS kiểm tra mẫu contrast, touch target và skip link. |

[PDF nghiệm thu](evidence/v6.3.1-academic/NFTicket-UI-UX-FINAL-REVIEW-V6.3.1.pdf) giữ 35 trang với 35 ảnh khác nhau. [Manifest](evidence/v6.3.1-academic/screenshots-final/screenshot-manifest.json) ghi 47 bằng chứng, gồm bốn bước của form, tạo sự kiện đang chờ và đã xác nhận, từ chối giao dịch, sai mạng, hồ sơ không đủ quyền, chuyển nhượng và quản lý nhân viên. Trang 5 và 6 theo cùng sự kiện #2 và cùng mã giao dịch. Trang 34 ghi hash đề xuất Safe và hash duyệt thứ hai, trang 35 ghi hash thực thi. Các vùng cắt được đối chiếu từng pixel với ảnh gốc. [Kết quả đối chiếu](evidence/v6.3.1-academic/evidence-verification.json).

Các log của lượt chạy hợp lệ nằm trong [thư mục regression](evidence/v6.3.1-academic/regression). Xem [receipt và trạng thái tài chính](evidence/v6.3.1-academic/screenshots-final/financial-receipts.json), [quyền ví trên demo](evidence/v6.3.1-academic/live-wallet-roles.json), [runtime fingerprint](evidence/v6.3.1-academic/runtime-fingerprint.json) và [danh sách tệp thay đổi](evidence/v6.3.1-academic/CHANGED_FILES.md).




## Final UI polish · 06/12/2026

| Khu vực | Thay đổi |
| --- | --- |
| Staff | Thu gọn bộ chọn và gom số liệu thành một hàng ở mobile. Nút kiểm tra vé vẫn xuất hiện khi mục nhập thủ công đóng. Lần xác minh mới xóa kết quả xác nhận cũ trước khi đọc kết quả hiện tại. |
| Arbitrator | Case detail nằm trong workspace phân xử và kiểm quyền theo từng hồ sơ. Tỷ lệ nhập bằng phần trăm, quy đổi đúng đến hai chữ số thập phân. Dự phòng và doanh thu còn lại dùng phép tính số nguyên theo giá gốc từng vé. |
| Buyer | Ví lọc trạng thái trên trang đang xem, giữ phân trang máy chủ và hiện rõ số vé toàn ví. Poster giữ trọn nội dung. Khoản hoàn một phần hiển thị cạnh giá gốc. |
| Admin và Organizer | Sidebar là điều hướng chính. Trang sự kiện có bảng, tìm kiếm và lọc trạng thái qua API theo quyền hiện tại. Tài chính hiển thị riêng dự phòng hoàn, nghĩa vụ còn lại và doanh thu có thể rút. |
| Khám phá và mua vé | Khối mở đầu mobile gọn hơn, ảnh chi tiết thấp hơn và chính sách V4 có thể mở khi cần. Giao dịch thay thế cùng nội dung hiển thị trạng thái xác nhận sau receipt. |

Phạm vi quản lý người tham gia là quyền sở hữu vé và lịch sử check-in theo quyền đã có. Dữ liệu cá nhân và quyền ví giữ theo API hiện tại. MetaMask extension, Side Panel thật và camera vật lý thuộc nghiệm thu thiết bị. Lượt tự động sử dụng ví EIP-1193 và ảnh QR cục bộ.

### Kết quả nghiệm thu

- Typecheck, lint, build, 71 ca hợp đồng, 55 ca API và 6 ca frontend đã qua. Browser regression dev và build kiểm tra các luồng người dùng và phép đo responsive.
- Cả V4 dev và build hoàn thành A–G trên Hardhat 31337. Staff kiểm tra lại đúng QR đã check-in, UI hiển thị từ chối và projection có đúng một lượt xác nhận. Lượt 390×844 xác minh camera và hai nút thao tác trong viewport đầu tiên. [Log V4 dev](evidence/v6.3.1-polish/dev-viewport-retry.stdout.log) · [Log V4 build](evidence/v6.3.1-polish/final-built.stdout.log)
- Bốn trường hợp hoàn do hủy, phân xử 30%, phân xử 100% và quá hạn có thẻ vé riêng, kèm tỷ lệ, giá gốc, khoản hoàn, số dư nghĩa vụ và receipt. Các trang phân xử phân biệt một lượt duyệt, đủ hai lượt và đã thực thi. [Receipts](evidence/v6.3.1-polish/screenshots-final-built/financial-receipts.json)
- PDF có 35 trang, mỗi trang một ảnh. Đối chiếu SHA-256 của manifest và digest điểm ảnh nhúng xác nhận 35 ảnh riêng biệt. Hai ảnh tập trung vào khung chờ check-in và xác nhận khiếu nại được crop từ ảnh gốc có checksum và tọa độ trong manifest. [PDF](evidence/v6.3.1-polish/NFTicket-UI-UX-FINAL-REVIEW-V6.3.1.pdf) · [Manifest](evidence/v6.3.1-polish/screenshots-final-built/screenshot-manifest.json) · [Kiểm tra bằng chứng](evidence/v6.3.1-polish/evidence-verification.json)

## Nghiệm thu lại trên Windows · 06/12/2026

Demo tại `http://localhost:5173` chạy V4 trên Hardhat Local 31337. API, manifest, bytecode, Safe 2/3 và sáu metadata cùng scope trong MongoDB đã khớp. [Deployment](evidence/v6.3.1-reconciliation/windows-dec06/deployment-verification-final.json)

| Kiểm tra | Kết quả |
| --- | --- |
| Compile, typecheck, lint, build và integration | VERIFIED. Lượt đầu phát hiện import type thừa. Lint chạy lại thành công sau khi sửa. |
| Contract, API và Frontend | VERIFIED. 71 Contract, 55 API, 6 Frontend. |
| Browser V4 trên build | VERIFIED. Lượt đầy đủ sau bản sửa quyền Admin bao phủ sáu actor và các luồng A–G. Các ca ghi gồm chuyển NFT, QR, Safe 2/3, hoàn tiền 0/30/100%, timeout và đối chiếu số dư. Lượt build cuối kiểm riêng bố cục mới và giao dịch mua. |
| Browser V4 trên Vite dev | VERIFIED. Lượt chạy lại hoàn thành đủ A–G và 27 kiểm tra được ghi trong raw log. |
| Browser tổng quát dev và build | VERIFIED. Cả hai chạy thành công sau khi cập nhật locator cho wizard, ví vé, scanner thu gọn và danh sách quản trị đã phân route. Các log lỗi trước khi sửa vẫn có trong thư mục bằng chứng. |
| Admin đồng thời là chủ sự kiện | VERIFIED. Hồi quy tài chính V2 qua chính màn hình quản lý xác nhận hai ca sau khi sửa xử lý địa chỉ checksum. |
| Bố cục chi tiết sự kiện và khu mua vé | VERIFIED. Sửa grid area kế thừa khiến booking rơi xuống dưới nội dung và khung ảnh để dư khoảng trống. Đối chiếu 9 chiều rộng trên demo đang chạy và chụp lại pending/success qua giao dịch V4 trên bản build sau khi sửa CSS. |
| Release tests và preflight | VERIFIED. 7 ca release và 2 ca preflight. |
| MetaMask thật, Side Panel và camera vật lý | IMPLEMENTED BUT NOT VERIFIED trong lần chạy này. Chrome dùng cầu nối ví EIP-1193 cục bộ. |
| Trang quản lý người tham gia riêng | NOT SUPPORTED IN BASELINE. Dùng lịch sử check-in và dữ liệu vé theo quyền hiện có. |

[PDF 22 trang đã render kiểm tra](evidence/v6.3.1-reconciliation/windows-dec06/NFTicket-UI-UX-FINAL-REVIEW-V6.3.1.pdf) · [Ảnh và metadata theo actor](evidence/v6.3.1-reconciliation/windows-dec06/review-final/screenshot-manifest.json) · [Receipts và đối chiếu tài chính](evidence/v6.3.1-reconciliation/windows-dec06/v4-dev-retry/financial-receipts.json) · [Danh sách thay đổi và raw logs](evidence/v6.3.1-reconciliation/windows-dec06/CHANGED_FILES.md)

## Hồ sơ nghiệm thu phiên trước

**V6.3.1 review candidate: VERIFIED for local V4 workflows and the listed UI coverage.** This is a reconciled V6.3.1 worktree, not a new product version. The original V6.2 checkout and its runtime were preserved. The interface uses a separate Hardhat Local deployment (31337), a separate API port, and a separate MongoDB database.

## Actor workspaces

| Actor | UI coverage | Status |
|---|---|---|
| Visitor | Homepage hero and search, category/status filtering, open-sale and upcoming events, discovery cards, event detail and ticket purchase panel | VERIFIED |
| Buyer | Purchase pending/success states, NFT ticket wallet, actual status groups, QR/EIP-712 action and download, transfer eligibility, refund, dispute submission/history, refund claims | VERIFIED |
| Admin | Overview, organizer role table/search/grant/revoke, event management, transactions and role-separated navigation | VERIFIED |
| Organizer | Independent account #3, dashboard, four-step event creation, event/staff management, V4 escrow/revenue and settlement | VERIFIED |
| Staff | Assigned-event selection, scanner/manual fallback, valid/pending/success/duplicate states, compact mobile scanner | VERIFIED |
| Arbitrator | Safe-owner case list, evidence authorization, dispute detail, proposal, single approval, duplicate rejection, 2-of-3 execution and result | VERIFIED |

There is no standalone participant-management screen in the baseline. Ticket ownership and allowed check-in history are presented through their existing workflows. The implementation does not collect extra participant personal data.

## Design and interaction

- Purple remains the primary brand color, balanced with white, pale gray, navy text, and operational status colors. Cards, spacing, control heights, and headings are consistent across public pages and workspaces.
- Public pages use a wide discovery layout, local event artwork, useful search/categories/status filters, opening-soon information, detail metadata, ticket policy, sale availability, total cost, and clear pending/success/failure states.
- Buyer ticket actions are conditional on on-chain ownership and eligibility. QR proof details are collapsed; screenshots redact QR payloads. Transfer completion requires the expected `Transfer` receipt before ownership changes in the UI.
- Admin routes are separated into overview, organizer management, events, and transactions. Organizer views are filtered to the signed-in organizer and tested separately from Admin #0.
- Event creation keeps form state across four steps, uses native constraints and required fields, shows the selected cover and transaction state, exposes progress with `aria-current="step"`, and moves focus to the new step heading.
- Responsive tables sit in named, keyboard-scrollable regions. Tables, forms, financial panels, QR modal, ticket wallet, scanner, and case screens were swept at 320, 375, 390, 430, 768, 1024, 1366, 1440, and 1920px where recorded in the V4 manifest.
- The mobile Staff scanner was captured at 390×844. A physical camera and a browser with an actual MetaMask side panel were not part of automated acceptance.
- No persistent yellow “test environment” banner was reintroduced. Simulated ETH is labeled beside ticket prices, balances, and transactions.

## Demo dataset

The isolated V4 sandbox contains six events with distinct local cover art, descriptions, categories, locations, sale windows, prices, capacities, and per-wallet limits: concert, technology conference, workshop, exhibition, academic symposium, and student-community day. The images are served locally from `apps/web/public/images`. They are genuine V4 events with confirmed receipts and published metadata, not display-only fixtures. Their deployment scope and transaction hashes are recorded in [`demo-events-v4.json`](evidence/v6.3.1-reconciliation/demo-events-v4.json).

## Verification summary

| Check | Result | Evidence |
|---|---|---|
| Solidity compile | PASS | [`compile.stdout.log`](evidence/v6.3.1-reconciliation/regression/compile.stdout.log) |
| TypeScript typecheck | PASS | [`typecheck-final.stdout.log`](evidence/v6.3.1-reconciliation/regression/typecheck-final.stdout.log) |
| Lint | PASS | [`lint-final.stdout.log`](evidence/v6.3.1-reconciliation/regression/lint-final.stdout.log) |
| Contract/API/frontend unit suites | PASS: 71 / 55 / 6 | [`npm-test-final.stdout.log`](evidence/v6.3.1-reconciliation/regression/npm-test-final.stdout.log) |
| API build and web build | PASS | [`api-build.stdout.log`](evidence/v6.3.1-reconciliation/regression/api-build.stdout.log), [`web-build.stdout.log`](evidence/v6.3.1-reconciliation/regression/web-build.stdout.log) |
| V4 browser development E2E | PASS | [`browser-v4-final.stdout.log`](evidence/v6.3.1-reconciliation/regression/browser-v4-final.stdout.log) |
| V4 browser built E2E | PASS | [`browser-v4-built.stdout.log`](evidence/v6.3.1-reconciliation/regression/browser-v4-built.stdout.log) |
| Release checks and integration | PASS | [`release.stdout.log`](evidence/v6.3.1-reconciliation/regression/release.stdout.log), [`integration.stdout.log`](evidence/v6.3.1-reconciliation/regression/integration.stdout.log) |
| Legacy generic browser suite | PARTIAL: the latest run stops when its date-field locator reaches the hidden wizard step. The dedicated V4 browser suite verifies event creation and the complete V4 flows. | [`browser-dev-final.stdout.log`](evidence/v6.3.1-reconciliation/regression/browser-dev-final.stdout.log), [`browser-dev-final.exit.txt`](evidence/v6.3.1-reconciliation/regression/browser-dev-final.exit.txt) |

The legacy browser suite was updated where its expectations referred to the pre-redesign empty state, warning banner, navigation labels, and wizard. Its latest run and earlier stale-selector runs are retained as raw logs. V4 claims rely on the dedicated V4 harness, not V1/V2/V3 browser output.

## Review PDF and evidence

The requested 22-page review is [`NFTicket-UI-UX-FINAL-REVIEW-V6.3.1.pdf`](../NFTicket-UI-UX-FINAL-REVIEW-V6.3.1.pdf). The screenshot manifest supplies actor, wallet, route, viewport, contract version, deployment identity, expected state, and observed state for each image. Full-page images are retained alongside undistorted viewport crops. See the [V4 screenshot manifest](evidence/v6.3.1-reconciliation/screenshots-v4/screenshot-manifest.json), [changed-files report](evidence/v6.3.1-reconciliation/CHANGED_FILES.md), and [workspace reconciliation](WORKSPACE_RECONCILIATION.md).

## Manual-only items

| Item | Status |
|---|---|
| Real MetaMask extension popup and local network setup | IMPLEMENTED BUT NOT VERIFIED |
| Physical camera capture in this browser session | IMPLEMENTED BUT NOT VERIFIED |
| MetaMask side-panel viewport behavior | IMPLEMENTED BUT NOT VERIFIED |
| Standalone participant-management page | NOT SUPPORTED IN BASELINE |

The injected EIP-1193 wallet used for local automation is a test transport, not a MetaMask extension. No real funds or public chain were used.

### Modern Web Guidance

- **`responsive-table`**: I wrapped overflowing tables in named, focusable regions so keyboard users can scroll without losing the table context (`"Add a `tabindex=\"0\"` attribute to the container"`).
- **`forms`**: I kept the four-step wizard’s state, progress, and step-heading focus explicit, and route native validation back to the invalid field (`"clearly display progress through a multi-page form"`).
- **`accessibility`**: I used visible labels for controls and named navigation/table regions rather than relying on placeholder text (`"Provide a label for all form controls"`).

