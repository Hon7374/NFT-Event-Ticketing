# Đóng gói và xác minh NFTicket

## Ba archive

`npm run submission -- --ocr` tạo thư mục release mới trong `dist-submission/`:

| Archive | Nội dung |
| --- | --- |
| `NFTicket-DEMO.zip` | Web, API, contract, cấu hình chạy/deploy, dữ liệu seed và hướng dẫn chạy demo. |
| `NFTicket-SUBMISSION-SOURCE.zip` | Toàn bộ source, tests, scripts, tài liệu, 10 PUML, SVG/PNG, ledger và báo cáo nghiệm thu. |
| `NFTicket-EVIDENCE.zip` | Bằng chứng lịch sử, ảnh, receipt, logs và chỉ mục hash. |

Mỗi archive có manifest liệt kê đường dẫn, byte và SHA-256 của mọi tệp. `NFTicket-archives.json`, receipt, acceptance JSON và verification JSON ghi hash của từng ZIP bên ngoài ZIP. Vì vậy hash phản ánh đúng archive đã phát hành và không tạo vòng tự tham chiếu.

## Xác minh độc lập

```powershell
npm run submission -- --ocr
npm run submission:verify -- --ocr --rebuild
```

Verifier kiểm tra exact manifest, thiếu/thừa, duplicate, path an toàn, CRC, hash từng tệp, liên kết tài liệu, chỉ mục evidence lịch sử, PNG/SVG, OCR và nội dung bí mật. `--rebuild` giải nén source và demo vào thư mục mới riêng biệt; chạy `npm ci`, build, typecheck, lint, contract/API/frontend tests, preflight, release tests và E2E development/production từ source. Nó cũng cài và build DEMO, chạy deploy trên Hardhat 31337 cùng MongoDB cô lập, `demo:check`, `demo`, seed và kiểm tra ba sự kiện trong Chromium.

Lệnh, thời gian UTC, exit code, stdout hash, dung lượng ZIP và SHA-256 nằm trong sidecar `NFTicket-verification.json`, `NFTicket-acceptance.json`, `NFTicket-archives.json` và `NFTicket-FINAL-HANDOFF-REPORT.md` cạnh ba archive. Đường dẫn release hiện tại được ghi trong `dist-submission/master-v3-latest.json`.

Không đưa `.env` thật, node_modules, cache, database runtime, browser profile, mnemonic, private key hoặc credentials vào gói. Dữ liệu MongoDB gốc không bị reset. Human signoff hai người, extension MetaMask thật và camera vật lý vẫn giữ `NOT TESTED` nếu chưa chạy thủ công.

## Lịch sử

Các ZIP OPTIMIZED và FINAL cũ cùng receipt và verification của phiên trước vẫn được giữ nguyên. Hash trong tài liệu cũ thuộc đúng bản phát hành được ghi tại đó. Kết quả mới nhất phải đọc từ release trỏ bởi `dist-submission/master-v3-latest.json` và sidecar của release đó.
