# Cài đặt, triển khai và phục hồi

V6.1 cần deployment V2 mới khi thử bytecode mint đã cập nhật. Giữ manifest cũ để rollback theo scope. Dùng `docker compose --env-file infra/staging.env.example -f infra/compose.staging.yml --profile monitoring config --quiet` để kiểm cấu hình mẫu, sau đó nghiệm thu riêng với secret mounts và deployment manifest của staging. [Gates triển khai](MASTER_V6_1_FINAL_REPORT.md)

## V6 staging và local

Local dùng `npm run deploy:v2` và cấu hình `CONTRACT_VERSION=2` để chọn manifest riêng. Staging dùng `infra/compose.staging.yml`, một MongoDB replica set và một RPC chain được cấp. Cài secret mounts, manifest, origin và chứng chỉ trước khi chạy `docker compose -f infra/compose.staging.yml config`. Compose và HTTPS cần được nghiệm thu ở môi trường đích. [Secret](security/SECRET_MANAGEMENT.md) · [Rollback](architecture/CONTRACT_MIGRATION.md).

Trong V4, `SHUTDOWN_TIMEOUT_MS` mặc định 15000 (100–120000). SIGINT/SIGTERM dừng timer và ngừng nhận kết nối, chờ HTTP, chờ sync, ngắt MongoDB rồi đóng RPC. Quá hạn, tiến trình ghi tên giai đoạn và thoát mã 1. Supervisor có thể khởi động lại với cùng DB và deployment. Liveness dùng `/api/live`, readiness dùng `/api/health`.

Để chuẩn bị Sepolia, dùng checkout riêng vì deploy ghi `.local/deployment.json` trong checkout. Cấu hình test RPC, `SEPOLIA_RPC_URL`, ví Sepolia riêng, `CHAIN_ID=11155111`, `RPC_URL` cho API, URI MongoDB riêng, `PUBLIC_API_URL` và `WEB_ORIGIN` HTTPS. Biên dịch, triển khai bằng `npm run deploy:sepolia`, so receipt/code và confirmation depth trước khi mở API. Chỉ chạy bước gửi giao dịch khi đã có test ETH và quyền triển khai. V4 kiểm tra local.

[README](../README.md) là luồng cài local chuẩn. Môi trường kiểm chứng: Windows, Node 24.12.0, npm 11.12.1, Python 3.12, Hardhat 3.21.2, MongoDB 8.0.17. Lockfile khóa version; Hardhat đăng ký rõ 5 plugin Ethers/Chai/Mocha/NetworkHelpers/Typechain, không còn toolbox umbrella. Không dùng cú pháp plugin Hardhat 2.

## Cấu hình

| Biến | Mặc định / vai trò |
| --- | --- |
| NODE_ENV | development cho HTTP local; production dùng cookie secure + HTTPS |
| PORT | 4000, API chỉ listen loopback |
| WEB_ORIGIN | http://localhost:5173, phải khớp origin trình duyệt |
| PUBLIC_API_URL | http://localhost:4000, metadata URI phải tiếp tục truy cập được sau mint |
| MONGODB_URI | mongodb://127.0.0.1:27017/nfticket |
| RPC_URL / CHAIN_ID | http://127.0.0.1:8545 / 31337, khớp deployment |
| CONFIRMATIONS | 1 local; trong khoảng 1–64 |
| INDEXER_INTERVAL_MS | 3000, tối thiểu 1000 |
| PROJECT_ROOT | root chứa .local/deployment.json; dùng khi vận hành runtime ở vị trí riêng |
| VITE_API_URL | rỗng dùng proxy /api; chỉ đặt URL công khai, không nhét secret vào VITE_* |

API đọc `.env` root. Vite development proxy mặc định 4000. Nếu đổi port/origin, chỉnh proxy hoặc VITE_API_URL tương ứng và restart đúng dịch vụ. Không ghi đè `.env` đã có bằng bản mẫu.

## Dịch vụ và build

MongoDB: Docker Compose với volume hoặc `npm run mongo` dùng .local/mongo; không xóa volume/dbPath. Hardhat: `npm run chain` chỉ khi chưa có chain cần giữ. Môi trường mới: `npm run deploy` rồi API/web; `npm run seed` tùy chọn tạo event thật và quyền staff. Môi trường đang chạy: giữ deployment đúng receipt/code, không redeploy để vượt qua lỗi cấu hình.

```powershell
npm run build
npm run start -w @nfticket/api
# Static web: phục vụ apps/web/dist với SPA fallback và reverse proxy /api
npm run demo:check
npm run demo
```

API build tại apps/api/dist/server.js. Vite preview là công cụ xem bản build, không tự cấu hình proxy backend cho triển khai public. Camera ngoài localhost cần HTTPS; backend cookie production cũng cần HTTPS. Chưa triển khai public trong V2.

## Phục hồi an toàn

Hardhat local nằm trong RAM: giữ terminal node trong suốt demo. Nếu node đã bị người vận hành dừng, chain cũ không thể phục hồi bằng MongoDB. Chỉ deploy mới sau khi chấp nhận tạo môi trường mới; metadata/session/projection có scope deployment nên không bị hiểu là dữ liệu chain mới. Không reset DB để xử lý nonce ví. Nếu ví giữ nonce cũ, chỉ xóa dữ liệu hoạt động của tài khoản trên mạng local tương ứng sau khi xác định chain đã đổi.

Indexer có một writer/scope. Không chạy nhiều API indexer trên cùng DB nếu chưa có distributed lock. Mất RPC/Mongo trả lỗi hữu hạn; khôi phục dịch vụ rồi retry. Reorg rebuild projection của đúng scope và giữ metadata; không chạy tác vụ thủ công xóa collection.

Sepolia chỉ có cấu hình tùy chọn (`npm run deploy:sepolia`), chưa được kiểm chứng deploy. Không đưa private key vào source/ZIP và không dùng ETH mainnet. V2 không gửi giao dịch lên mạng public.
