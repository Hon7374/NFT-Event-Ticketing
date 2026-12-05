# NFTicket V6.3.1 · Đối chiếu phản biện

| # | Vấn đề và nguyên nhân | Sửa đổi hoặc phép kiểm | Kết quả thực tế và giới hạn | Trạng thái |
|---|---|---|---|---|
| 1 | Chưa có receipt từ popup MetaMask | Người dùng mua một vé bằng Buyer #1 trên deployment demo | Bộ kiểm đọc lại receipt block 12, giá 0,005 ETH và NFT #2. Các thao tác popup khác chưa có receipt của người dùng. [Receipt](evidence/v6.3.1-completion/live-metamask-purchase.json) | PARTIALLY RESOLVED |
| 2 | Camera mô phỏng chưa chứng minh phần cứng | Chrome dùng webcam Acer và component quét của ứng dụng | Camera 640×480 giải mã từ màn hình thứ hai. Xem bước ký/xác minh vé có scope riêng. [Camera](evidence/v6.3.1-completion/physical-camera-second-screen.json) | PARTIALLY RESOLVED |
| 3 | Cấu hình legacy có thể dùng endpoint sai | Network guard backend và client, dùng deployment V4 mặc định | Kiểm lại non-loopback, sai instance, manifest, receipt, bytecode và Safe trên fixture. [API](evidence/v6.3.1-completion/regression-final/test.stdout.log) | RESOLVED & VERIFIED |
| 4 | Hai ca browser tài chính bỏ sót vòng đời | `browser-financial.ts` tạo sự kiện có metadata, thu thập QR, receipt, escrow và projection | Settlement, cancellation, hoàn 30/100/0%, timeout và từ chối lộ hồ sơ đã chạy. MetaMask thật chỉ xác nhận ca mua đã ghi. [Luồng UI](evidence/v6.3.1-completion/financial-final/financial-receipts.json) | PARTIALLY RESOLVED |
| 5 | Ảnh cũ có loading và metadata thiếu | Chờ UI, font, ảnh. Chụp quyền, danh sách hồ sơ và kết quả từ test ứng dụng | Có ảnh công khai desktop/mobile và bốn nhóm thao tác chính. Thiết bị Side Panel chưa chụp đủ. [Ảnh trọng tài](evidence/v6.3.1-completion/financial-final/v4-arbitrator-resolution.png) | PARTIALLY RESOLVED |
| 6 | Startup marker thiếu owner | `start-lock.mjs` lưu PID và khóa listener. Marker chết được phục hồi khi PID đã thoát | Cold container có đúng ba sự kiện, gọi lại reuse, race bị từ chối. Windows unit kiểm marker chết và marker sống. [Cold](evidence/v6.3.1-completion/startup-container.json) · [Windows](evidence/v6.3.1-completion/start-lock.stdout.log) | RESOLVED & VERIFIED |
| 7 | Timeout phân bổ cho toàn sự kiện | Test một trong hai Buyer gửi hồ sơ và chờ deadline | Toàn entitlement được hoàn 100%. Điều này trì hoãn doanh thu khi thiếu quyết định. [Ca timeout](evidence/v6.3.1-completion/v4-contract-expanded.stdout.log) | DOCUMENTED DESIGN LIMITATION |
| 8 | V4 có ít test riêng | `EventTicketNFTV4.ts` tăng ca. `GovernanceV4.t.sol` thêm mô hình độc lập | 16 ca Solidity trên Hardhat, Foundry fuzz/invariant và 6 proof có bounds. Phạm vi callback và formal Safe còn giới hạn. [Foundry](evidence/v6.3.1-completion/forge-audit.stdout.log) · [Halmos](evidence/v6.3.1-completion/halmos-v4.json) | PARTIALLY RESOLVED |
| 9 | Ledger và freeze khác phạm vi | Fingerprint riêng runtime, lockfile, test, infra, packaging, từng V4/ABI/bytecode và Safe | Đối chiếu file và log theo candidate và manifest của gói. [Fingerprint](evidence/v6.3.1-completion/candidate-final.json) | RESOLVED & VERIFIED |
| 10 | Thiếu laptop Staff thứ hai | Giữ ứng dụng và RPC loopback, chuẩn bị tunnel giới hạn và hướng dẫn nghiệm thu | Đã dùng màn hình điện thoại cho camera. Chưa thao tác Staff trên laptop thứ hai. [Nghiệm thu local](REAL_LOCAL_ACCEPTANCE_V6_3_1.md) | BLOCKED BY ENVIRONMENT |
| 11 | Upstream pin version khác bản vá | Kiểm npm registry, audit, giải thích phụ thuộc | ethers 6.17.0 ghim ws 8.21.0. Solc mới nhất vẫn ghim tmp 0.2.6. Hardhat dòng 2 yêu cầu Mocha 11. Giữ 3 override đã kiểm thử. [Registry](evidence/v6.3.1-completion/dependency-registry.json) | BLOCKED BY UPSTREAM |
| 12 | High ở image mặc định | Rebuild Grafana, kiểm API/datasource/persistence, ghim overlay đã quét | 31 High ở stack gốc, 24 với overlay. Còn 8 Critical ở hai image fixture riêng. [Scan](evidence/v6.3.1-completion/container-images/summary.json) · [Overlay](evidence/v6.3.1-completion/grafana-patched-scan/summary.json) | PARTIALLY RESOLVED |
| 13 | Thiếu alert nguồn backup và lỗi vận hành | Thêm thực thi ghi job status, bộ đếm và 8 rule | Prometheus, Alertmanager và receiver xác minh 8 firing và 8 resolved với metric fixture. Backup drill tạo trạng thái thật. [Pipeline](evidence/v6.3.1-completion/alert-delivery.json) | PARTIALLY RESOLVED |
| 14 | Dữ liệu search nhỏ | Đo bật/tắt với 1.000 và 10.000 event canonical | 10.000 event đạt 777 ms ở 10 worker khi bật index. 25 worker vẫn 1.504 ms. [Kết quả](evidence/v6.3.1-completion/performance-comparison.json) | PARTIALLY RESOLVED |
| 15 | Banner thường trực, lỗi layout và thiếu feedback | Giữ banner sai mạng, thêm danh sách/quorum có trạng thái và kiểm desktop/mobile sau tải | Chín viewport có ma trận đối chứng cũ. Lần này đã chụp lại ở 390/1440 và kiểm luồng V4. [Kiểm viewport](evidence/v6.3.1-completion/public-browser/checks.json) | PARTIALLY RESOLVED |

## Rubric

| Tiêu chí | Trọng số | Điểm đề xuất | Căn cứ và giới hạn |
|---|---:|---:|---|
| Ý tưởng | 10% | 9/10 | Vé NFT và QR có nhu cầu đối chiếu chủ và trạng thái. Giới hạn mua theo ví vẫn theo địa chỉ. |
| Kiến trúc | 15% | 9/10 | Scope chain và Mongo được đối chiếu. Writer mất quyền do sự cố cần chạy recovery có xác minh. |
| Contract và tài chính | 20% | 9/10 | Mô hình và Safe có test riêng. Timeout còn đánh đổi kinh tế. |
| Nghiệp vụ và QR | 15% | 9/10 | Chrome qua nhiều luồng tài chính. Buyer MetaMask và camera đã có minh chứng riêng, chưa đủ các ca popup. |
| Giao diện | 10% | 9/10 | Metadata, trạng thái, bộ lọc và quorum có minh chứng. Side Panel thật cần chụp bổ sung. |
| Bảo mật | 10% | 8/10 | Guard local và ACL hồ sơ có test. Container gate giữ HOLD. |
| Hiệu năng và vận hành | 10% | 8,5/10 | Workload lớn và cải thiện Staff có số liệu. Bật index 10.000 ở 25 worker vẫn vượt SLO. |
| Nghiệm thu và evidence | 10% | 8,5/10 | Source, manifest, screenshot và ledger riêng. Laptop Staff thứ hai chưa được nghiệm thu. |

**Điểm đề xuất theo phạm vi đã kiểm chứng là 8,8/10.**

## V4 · Requirement-to-test traceability

| Requirement | Giao diện hoặc hàm | Ca xác nhận | Phạm vi đã xác minh |
|---|---|---|---|
| V4 đúng mạng và Safe đúng cấu hình | Constructor, `getThreshold`, `getOwners`, `getModulesPaginated` | Guard API V4, `rejects a resolution when the Safe…` | Fixture tách khỏi demo. Threshold 1 hoặc bật module không thể ghi quyết định và giữ escrow. |
| Tạo và cập nhật event | `createEvent`, `getEventDetails`, `updateEventStatus`, `getEventLifecycle` | `keeps organizer administration…`, Chrome tạo và xuất bản metadata, regression legacy | Người ngoài không tạo. OPEN/CLOSED và thời điểm theo chain. Một vài biên cập nhật pause riêng chưa có ca V4 độc lập. |
| Ví và ERC-721 | `ownerOf`, `balanceOf`, `tokenOfOwnerByIndex`, `tokenURI`, `approve`, `setApprovalForAll`, `transferFrom`, `safeTransferFrom` | `mints enumerable tokens…`, `preserves V4 ownership…`, transfer cutoff và model | Cấp phép, chuyển thành công, từ chối receiver, rollback, vé đã dùng và cutoff. Từng callback phức tạp có scope còn mở. |
| Mua, giới hạn và sức chứa | `buyTicket`, `purchasedBy`, `totalSupply` | `enforces cumulative wallet limits…`, `checks sale half-open…`, `admits only one…`, Foundry | Trả sai, mua 0 giá, quá hạn mức, rollback, cùng block chỉ một người nhận vé còn lại. |
| Quản trị và Staff | `grantRole`, `revokeRole`, `checkinRole`, `setCheckinStaff`, `isCheckinStaff` | `keeps organizer administration…`, Admin Chrome, QR và model | Chủ event quản lý Staff riêng. Thay đổi block làm mới quyền Staff. |
| Proof và check-in | `checkInWithProof`, `isTicketUsed`, `getTicketEvent`, `getTicketStatus`, `ticketNonces`, `invalidateProof` | `validates check-in time…`, `preserves one admission…`, QR regression | EIP-712 owner/domain/event/nonce, TTL, used và 2 staff cùng submit. ERC-1271 chưa có bài nghiệm thu riêng. |
| Hủy và claim | `cancelEvent`, `claimRefund`, `getRefundStatus` | `rolls back a failed refund…`, Chrome B, Halmos double refund | Giữ nguyên nghĩa vụ khi recipient từ chối ETH. Hoàn đúng giá, tăng nonce và chặn claim lặp. |
| Nộp khiếu nại và hạn | `openDispute`, `disputeEvidence`, `disputeCount`, `disputeFiledByTicket`, `disputeDeadlines` | `binds each dispute…`, `applies timeout…`, Chrome C–G | Đúng owner, vé trả tiền, sai event và trùng. Nội dung ảnh nằm ở kho evidence, hash ràng buộc với chain. |
| Quyết định và giải ngân | `resolveDispute`, `decisionHash`, `getGovernancePhase`, `resolveTimedOutDispute`, `finalizeEvent`, `withdrawEventRevenue` | Safe 2/3 và rotation, Chrome A/C/D/E/F, Halmos, Foundry | 0/30/100%, timeout biên, replay, giữ reserve và rút đồng thời độc lập event. Safe thực kiểm riêng với model stub. |
| Sổ nghĩa vụ | `getEventFinancials`, `totalLiability`, số dư EVM | Kiểm thất bại payout, Foundry, Halmos và soak reconciliation | Các nghĩa vụ và số dư đúng trong fixture. Không suy rộng sang mọi chuỗi callback hoặc thiết kế hỗ trợ giao dịch thật. |

[Hardhat trực tiếp](evidence/v6.3.1-completion/v4-contract-expanded.stdout.log) · [Browser](evidence/v6.3.1-completion/financial-final/financial-receipts.json) · [Formal](evidence/v6.3.1-completion/halmos-v4.json)
