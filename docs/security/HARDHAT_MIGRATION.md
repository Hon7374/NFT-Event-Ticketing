# Hardhat và dependency audit

| Thử nghiệm | Kết quả kiểm tra |
| --- | --- |
| V5.1 checkout, Hardhat 3.21.2 | Baseline cài sạch. Audit đầy đủ 1 Critical và 10 High. Audit production 2 High. |
| Hardhat 3.24.0, ethers plugin 4.2.3 | Compile ra cùng ABI và bytecode đầy đủ. Cây dependency vẫn chứa Zod 3, và full audit vẫn có 1 Critical và 10 High. |
| Hardhat 2.30.0, lock ban đầu | Thay plugin Ethers/Chai và TypeChain. 32 test V5.1 và 35 tích hợp qua trên EVM và MongoDB local. Lock ban đầu còn mục High/Low. |
| Hardhat 2.30.0, lock tái tạo | `ws` 8.23.0 cho Ethers, giữ `ws` 7.5.14 của Hardhat. `cross-spawn` 7.1.0, `serialize-javascript` 7.1.4 và `tmp` 0.2.7. Kết quả registry 0 Critical và 0 High. Production 0 phát hiện. |

Nguồn advisory [Zod](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5), [cross-spawn](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) và [ws](https://github.com/advisories/GHSA-37g9-w4hg-h9qr). Hardhat 3.24.0 còn yêu cầu `zod ^3.23.8`. Ép major Zod sang các plugin đó có thể thay đổi hành vi config và matcher. Hardhat 2 dùng API config CommonJS và mở Node RPC fixture qua task `node:create-server`. Source ứng dụng, deployment TypeScript và Mocha test dùng ESM qua `tsx`. Chai 4.5, ethers plugin 3.1.4, matcher 2.1.2, network helpers 1.1.2 và TypeChain plugin 9.1.0. Kiểm với Node 24.14.1 và npm 11.11.0.

Cả hai ứng viên giữ Solidity `0.8.28+commit.7893614a`, Cancun và optimizer 200. Với Hardhat 2, đường dẫn source trong metadata khác. ABI và phần bytecode thực thi sau khi tách CBOR metadata có cùng SHA-256 với baseline. Giữ domain và trường EIP-712. [So sánh artifact](../evidence/master-v6/v5.1-preservation/compiled-artifacts.json).

Ứng viên đã chọn dùng override giới hạn theo package cha. npm 11.11 `ls --all` vẫn ghi `invalid` cho `ws`, `serialize-javascript` và `tmp` so với range gốc dù clean install đã dùng bản đã xác định trong lock. Giữ kết quả này trong evidence. CLI deploy V1/V2 và smoke WebSocket đã chạy trên cây đã resolve. Nhánh Hardhat 2 còn các mục Moderate và Low, gồm dependency tooling gián tiếp. Hardhat 2 có mốc kết thúc hỗ trợ nên việc duy trì cần theo dõi nhánh Hardhat 3 và bản vá upstream. [Lộ trình upstream](https://hardhat.org/docs/reference/hardhat-2-end-of-life).

Rollback dùng V5.1 Stable và manifest deployment gốc từ bản sao đã bảo toàn. Runtime API và web không dùng Hardhat để ký hoặc gửi giao dịch. Giữ runtime container với `npm ci --omit=dev`.
