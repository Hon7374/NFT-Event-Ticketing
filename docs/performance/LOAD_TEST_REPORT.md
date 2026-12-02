# Kiểm tải V2

Dataset local gồm 10 event on-chain. Hai vòng 25 mẫu ở 1, 10 và 25 worker cho danh sách, chi tiết, health và escrow. Tất cả phản hồi trong lượt load thành công. Ở 25 worker, p95 danh sách lần hai đạt 1,430 ms, vượt SLO 1,000 ms. p95 escrow 170–250 ms ở mức đó. Mẫu sử dụng ứng dụng thật, limiter mặc định và RPC loopback. [Dữ liệu](../evidence/master-v6/performance-v2/load-load.json).
