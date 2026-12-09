# Chạy V1 và V2

V1 dùng ABI và `.local/deployment.json` hiện hữu. V2 dùng ABI V2 và `.local/deployment-v2.json`. Khởi chạy một API với `CONTRACT_VERSION=2` cho V2. Có thể trỏ `DEPLOYMENT_FILE` đến manifest của môi trường. Scope được nhận diện bằng chain ID, địa chỉ hợp đồng và hash block deployment. Ví đọc cùng scope qua `/api/config`.

`npm run deploy:v2` chỉ hoạt động với localhost chain 31337 và manifest V2 mới. Giữ V5.1 Stable khi rollback và cấu hình lại V1 theo deployment đã lưu. Dữ liệu metadata V1 và V2 có scope riêng. Vé cũ tiếp tục dùng địa chỉ V1, và mọi giao dịch V2 cần được chủ ví ký trên deployment V2.
