# Kiểm stress V2

Danh sách event chịu hai vòng 200 request tại 25 và 100 worker trên 10 event. Vòng hai ở mỗi mức ghi 101 HTTP 429, phù hợp limiter 300 request mỗi cửa sổ bao gồm warmup. Ở 100 worker, p95 ghi 3,605 ms và 5,631 ms. Cùng API trả 200 sau cửa sổ recovery 61 giây. Sau workload, harness quyết toán và rút rồi xác nhận `totalLiability` và balance đều bằng 0. [Dữ liệu](../evidence/master-v6/performance-v2/load-stress.json).
