# NFTicket V6.3.1 Workspace Reconciliation

## Final UI polish

Trước khi sửa, kiểm tra lại checkout `5cccd59`, API 4000, Hardhat 8545 và MongoDB 27017. Manifest V4, bytecode, receipt triển khai, genesis, instance ID, Safe 2/3 và sáu metadata đều khớp. Các bài ghi dùng Hardhat Local 31337 và MongoDB riêng theo từng lượt. [Baseline deployment](evidence/v6.3.1-polish/baseline-deployment.json)

Tên tệp có hậu tố `(1)` chưa xuất hiện trong workspace và các thư mục tải xuống đã kiểm tra. Bản PDF 22 trang của lần nghiệm thu trước khớp cả bốn cặp ảnh trùng reviewer nêu. Đối chiếu dùng digest điểm ảnh nhúng và SHA-256 của PDF. [Kết quả đối chiếu ảnh cũ](evidence/v6.3.1-polish/reviewer-pdf-duplicates.json)

## Đối chiếu lại trên máy hiện tại

Checkout `NFTicket-V6.3.1-GitHub` theo nhánh `codex/reconcile-v631-ui` tại `5cccd59e0c0ec7618ed24b2b625ea56fb3786517`. Lịch sử Git nối tiếp ứng viên `95665c0` và mốc `983346b`. Checkout ban đầu sạch. Các địa chỉ đường dẫn ổ `D:` và tiến trình trong phần dưới thuộc phiên nghiệm thu trước.

Máy hiện tại chưa có listener ở 5173, 4000, 8545 và 27017 khi kiểm tra ban đầu. Stack V4 được khởi động từ checkout riêng, dùng MongoDB `nfticket_v631_review_dec06` và Hardhat Local 31337. Manifest, genesis, instance ID, receipt, bytecode, ABI V4 và Safe 2/3 được đối chiếu qua API và RPC. MongoDB có sáu metadata cùng deployment scope. Mỗi sự kiện demo có receipt xác nhận từ Organizer #3. [Đối chiếu deployment](evidence/v6.3.1-reconciliation/windows-dec06/deployment-verification-final.json) · [Receipts bộ dữ liệu](evidence/v6.3.1-reconciliation/windows-dec06/demo-events-v4.json).

Chênh lệch inventory bắt nguồn từ checkout V6.2 tại `7080618`. Cây Git của commit này chưa có `packages/contracts/test/EventTicketNFTV4.ts` và `apps/api/test/governance.test.ts`. Hai tệp đã có ở `983346b` và được mở rộng ở các commit sau. Lần chạy này ghi 71 ca Contract, 55 ca API và 6 ca Frontend. [Kết quả test](evidence/v6.3.1-reconciliation/windows-dec06/test.stdout.log)

## Hồ sơ đối chiếu phiên trước

Audit date: 2026-12-06 (Asia/Saigon). This reconciliation used the supplied acceptance request, the existing V6.3.1 Git history, the runtime process table, the deployment manifests, API configuration, and live Hardhat RPC responses.

## Finding

The UI report was produced from the wrong checkout. The original `D:\NFT-Event-Ticketing` checkout was on `upgrade/nfticket-v6.2` at `7080618`, while the V6.3.1 source is present in the existing Git history and its accepted branch at `95665c0` (parent `983346b`). The root runtime at the time of inspection was also split across that older checkout: Vite on 5173, API on 4000, and Hardhat on 8545. The API described the V1 deployment at `0x5FbDB2315678afecb367f032d93F642f64180aa3`.

The V6.3.1 V4 source was available, including the V4 contract, dispute APIs, Organizer and Arbitrator workflows, Safe deployment, and the prior V4 browser harness. No V4 functionality was reconstructed from screenshots or replaced with mock behavior.

## Workspace and runtime inventory

| Component | Original checkout/runtime at inspection | Reconciled review runtime |
|---|---|---|
| Source | `D:\NFT-Event-Ticketing`, branch `upgrade/nfticket-v6.2`, commit `7080618`; dirty user workspace | `D:\NFTicket-v631-reconciled`, branch `codex/reconcile-v631-ui`, base commit `95665c0` |
| Vite | PID 20720, port 5173, command rooted at `D:\NFT-Event-Ticketing` | Candidate Vite serves port 5173 after the original Vite process was stopped; API is configured to the candidate V4 runtime |
| API | PID 6828, port 4000, source rooted at `D:\NFT-Event-Ticketing` | PID 6988, port 14000, `CONTRACT_VERSION=4`, `RPC_URL=127.0.0.1:18545`, Mongo database `nfticket_v631_review` |
| Hardhat | PID 37760, port 8545, source rooted at `D:\NFT-Event-Ticketing` | PID 27260, port 18545, loopback-only Hardhat Local, chain ID 31337, non-forked instance |
| MongoDB | PID 15712, port 27017, data directory `D:\NFT-Event-Ticketing\.local\mongo` | Same MongoDB service; the candidate uses a separate database name and did not drop, clear, or seed the original database |

The review frontend is served from the reconciled checkout. The original API, Hardhat process, MongoDB storage directory, and user checkout were left running and were not reset. A filesystem backup of the original checkout was made at `D:\NFTicket-reconciliation-backup-2026-12-05` before review work.

## V4 deployment proof

The candidate manifest is [`deployment-v4.json`](../.local/deployment-v4.json). It matches the live Hardhat RPC and API `/api/config` response:

| Field | Verified value |
|---|---|
| Contract version | 4 |
| Chain ID | 31337 |
| Ticket contract | `0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9` |
| Dispute Safe | `0x34c385Fc34C3a2C4c66b668bfa4690794a9DF3bb` |
| Safe policy | 3 owners, threshold 2, no enabled modules |
| Hardhat instance ID | `0x43f586f3ba934eb0c93e8c205119879a1296d039fbdc1292e68492b34aa20e57` |
| Genesis hash | `0x8e195a0ac925b7a63d8f630d9bdd764685d165061b05267f9880bb72b5094042` |
| Deployment transaction | `0x7664ec4ccca7fc3d46ced2cb173666c27463357613807f51c07ea13d220fbc19` |
| Runtime bytecode Keccak-256 | `0x1e5b2d989f0ac71aaadfc50dccd3aa2119b0326ff21df9196c6203e703c8beaf` |
| API health | `ready=true`, Mongo connected, blockchain verified, indexer ready |
| Browser RPC | `http://127.0.0.1:18545` |

The API verifies receipt, block hash, code, `CONTRACT_VERSION`, Hardhat instance ID, genesis hash, V4 runtime code hash, Safe address, Safe singleton bytecode, threshold, owner count, and module policy at startup/health checks. Its public config now advertises the configured isolated RPC instead of hardcoding port 8545.

Full deployment data and command output are in [`deployment-v4.json`](../.local/deployment-v4.json), [`deploy-v4-sandbox.stdout.log`](evidence/v6.3.1-reconciliation/regression/deploy-v4-sandbox.stdout.log), [`api-build.stdout.log`](evidence/v6.3.1-reconciliation/regression/api-build.stdout.log), and the live health/config checks recorded in the regression log set.

## Baseline and fingerprint comparison

The historical baseline commit `983346b1c50fc979e88efb16d7d0d749eb272756` exists as the parent of the current V6.3.1 acceptance commit. Recomputing its file-scope fingerprint from that revision produces `30355367052340399ba75e40a375c9809d6e530969c5e1da4af0b4e49c5894bc` in [`fingerprint-baseline-983.json`](evidence/v6.3.1-reconciliation/fingerprint-baseline-983.json). The previously cited `25b40e98b7aff6014feff47a92e81d2c19f2f2aaefe1ab30b7c278d0e4299d18` was not reproducible from the available checkout and is not presented as verified.

The wrong V1 runtime address alone was not used to identify the mismatch. The conclusion is supported by branch/commit provenance, API-reported contract version, manifest fields, runtime bytecode hash, receipt, chain ID, Hardhat instance identity, genesis hash, Safe implementation, and the V4 ABI and source. Final candidate source fingerprints are recorded separately after all changes.

## Demo data isolation

The six-event review dataset is on the candidate Hardhat chain and in the separate `nfticket_v631_review` database. Each event was created through the Organizer flow: authenticated metadata draft, real V4 `createEvent` transaction, confirmed receipt, and API publish/index. The seeder refuses to run unless the API matches the expected V4 instance and both the on-chain event count and review API event count are zero. It does not overwrite or update existing events. See [`demo-events-v4.json`](evidence/v6.3.1-reconciliation/demo-events-v4.json) and [`seed-v631-review-demo.ts`](../scripts/seed-v631-review-demo.ts).

No mainnet, Sepolia, public RPC, real currency, or personal funded wallet was used. The local Hardhat accounts and ETH are disposable test fixtures.

