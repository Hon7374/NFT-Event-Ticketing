# Phạm vi và mục tiêu đo

Các workload chỉ chạy với EVM và MongoDB local tách biệt. Mục tiêu trước khi đo cho workload đọc không chịu rate limit là p95 ≤ 1 giây và lỗi ngoài giới hạn ≤ 1%. Sau stress và spike, kiểm phản hồi 200 từ cùng instance sau một cửa sổ limiter. Soak mục tiêu 30 phút, lưu đường thời gian RSS/heap và trạng thái từng phản hồi. Mức thử phụ thuộc số event và CPU máy chạy.

`npm run benchmark -- --v2 --label=...` tạo event, mua, check-in, hủy, hoàn, quyết toán và rút trên chain thử. `NFTICKET_BENCH_EVENTS` điều khiển kích thước. `NFTICKET_BENCH_LOAD=1` bật tải HTTP với `NFTICKET_BENCH_PROFILE=load|stress|spike|soak`. `NFTICKET_BENCH_WORKLOADS` chọn workload, `NFTICKET_BENCH_CONCURRENCY` và `NFTICKET_BENCH_SAMPLES` đặt mức. Limiter của API vẫn hoạt động. File `api-*` ghi gas và thời gian transaction, `load-*` ghi mẫu HTTP.

Concurrency của harness là số request worker trên một máy loopback. Kết quả chịu ảnh hưởng clock EVM, nơi đặt MongoDB và RPC, health probe và limiter. Giữ nguyên các tham số khi so sánh giữa các phiên bản.
