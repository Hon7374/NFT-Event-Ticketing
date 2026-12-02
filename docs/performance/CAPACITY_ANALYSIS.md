# Phạm vi và mục tiêu đo

Các workload chỉ chạy với EVM và MongoDB local tách biệt. Mục tiêu trước khi đo cho workload đọc không chịu rate limit là p95 ≤ 1 giây và lỗi ngoài giới hạn ≤ 1%. Sau stress và spike, kiểm phản hồi 200 từ cùng instance sau một cửa sổ limiter. Soak mục tiêu 30 phút, lưu đường thời gian RSS/heap và trạng thái từng phản hồi. Mức thử phụ thuộc số event và CPU máy chạy.

`npm run benchmark -- --v2 --label=...` tạo event, mua, check-in, hủy, hoàn, quyết toán và rút trên chain thử. `NFTICKET_BENCH_EVENTS` điều khiển kích thước. `NFTICKET_BENCH_LOAD=1` bật tải HTTP với `NFTICKET_BENCH_PROFILE=load|stress|spike|soak`. `NFTICKET_BENCH_WORKLOADS` chọn workload, `NFTICKET_BENCH_CONCURRENCY` và `NFTICKET_BENCH_SAMPLES` đặt mức. Limiter của API vẫn hoạt động. File `api-*` ghi gas và thời gian transaction, `load-*` ghi mẫu HTTP.

Concurrency của harness là số request worker trên một máy loopback. Kết quả chịu ảnh hưởng clock EVM, nơi đặt MongoDB và RPC, health probe và limiter. Giữ nguyên các tham số khi so sánh giữa các phiên bản.

## Phạm vi ứng viên V6.1

Danh sách phân trang gom metadata theo ID. Yêu cầu lọc đồng thời ở cùng block chia sẻ lượt đọc RPC đang chạy, với block tag cố định và bước kiểm lại block hash. Metadata được đọc riêng cho mỗi yêu cầu. Khi từ khóa có thể khớp metadata fallback, API đọc theo luồng tìm kiếm đầy đủ. Với từ khóa khác, API lọc metadata liên kết theo scope trước, rồi đối chiếu event ID, organizer, URI và trạng thái on-chain của ứng viên. Chi phí duyệt metadata scope vẫn tăng theo số bản ghi. [RPC trang danh sách](../evidence/master-v6.1/api-candidate.json) · [Benchmark tìm kiếm 1.000 event](../evidence/master-v6.1/load-load-1000-v61-selective.json)

Public API giữ ngân sách 300 yêu cầu/phút theo địa chỉ IP và xác thực giữ 40 yêu cầu/10 phút. `POST /api/checkin/verify` dùng 600 yêu cầu/phút theo mạng và 60 yêu cầu/phút theo ví sau khi xác minh phiên. IPv6 dùng quy tắc subnet mặc định của limiter. Proxy chỉ được bật hop tin cậy theo cấu hình staging, nơi API nằm sau reverse proxy. Các bộ đếm nằm trong process, nên nhiều replica cần store chia sẻ và kiểm thử lưu lượng NAT trước khi nghiệm thu.
