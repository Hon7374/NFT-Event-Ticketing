# So sánh trước/sau V2

[Dữ liệu máy đọc](evidence/optimization/20261114-234712/comparison.json). Snapshot công khai trước sửa:645 file, 24.190.952 byte gồm source/config/evidence/guides, không tính runtime/cache/secret. Dung lượng hai ZIP cuối xem receipt/verification bên ngoài ZIP; không nhúng hash tự tham chiếu trong tài liệu.

| Phạm vi đo giống nhau | Trước | Sau |
| --- | ---: | ---: |
| Code/config/test/assets (apps/packages/scripts + root config), file | 96 | 93 |
| Code/config/test/assets, byte logic | 745869 | 675262 |
| Dòng text trong phạm vi trên (bao gồm lock/generated ABI, không dùng như điểm chất lượng) | 15358 | 14332 |
| Lock entries | 687 | 650 |
| Toàn bộ web JS/CSS/HTML build raw | 1125839 | 1125839 |
| Cùng assets gzip level9 | 356975 | 356975 |
| Trang events2/limit 12: p50 ms | 140.02 | 57.89 |
| Trang events2/limit 12: RPC / metadata queries | 47 / 41 | 16 / 12 |
| Owner12 NFT cùng event: p50 ms | 166.06 | 122.71 |
| Owner12 NFT: RPC / metadata queries | 67 / 12 | 44 / 1 |
| npm audit toàn cây (high/moderate/low) | 23 (13/9/1) | 18 (8/9/1) |
| npm audit omit-dev | 0 | 0 |

API benchmark:41 event on-chain,12 NFT,2 warmups + 10 mẫu/workload, loopback RPC/mongod thật, CPU i7-12700H/Node24.12. Chỉ danh sách không lọc được phân trang sớm; đường lọc vẫn scan toàn bộ để không sai ngữ nghĩa. Owner dùng cache event view trong một request; không cache quyền/owner/nonce xuyên request. Fingerprint benchmark chỉ ID/total; integration deepEqual toàn DTO so với đọc đầy đủ. Đây là latency lab, không phải SLA production hoặc đánh giá tải lớn.

Frontend source và tất cả asset SHA giữ nguyên. Frontend reference được chụp **sau** tối ưu API; không coi đó là baseline toàn hệ thống trước API. Năm context/cache mới mỗi vòng: LCP median 292→308 ms, data ready median 321.38→320.52 ms; CLS 0.05009 ở cả hai; initial JS 219903 byte, search 1 request ở cả 10 mẫu. Timing dao động và vòng sau chậm hơn; **không có tuyên bố frontend nhanh hơn**. Đây không phải Lighthouse/field p75/INP.

Giữ lazy routes/scanner, Ethers/chunk splitting, native dialog, listener cleanup/AbortController, debounce250ms, polling giữ vé và QR mutex từ bản trước. Đã đối chiếu hướng dẫn performance hiện có với [React lazy](https://react.dev/reference/react/lazy), [effect cleanup](https://react.dev/reference/react/useEffect), [dialog showModal](https://developer.mozilla.org/en-US/docs/Web/API/HTMLDialogElement/showModal). Không thêm technique UI vì đo không cho thấy lý do đủ mạnh; không cài lại skill.

Gas receipt lab: create351302, buy+mint1NFT221517, checkin123848, withdraw64698. Mua/mint atomic nên không tách số gas giả. Không đổi Solidity và không tuyên bố giảm gas. Giữ dữ liệu Mongo/chain,284 evidence gốc và 34 bản tài liệu/script trước sửa; không có mục tiêu giảm byte bằng cách bỏ minh chứng.
