# Chỉ mục minh chứng NFTicket

Minh chứng V6.1 gồm ledger theo phiên chạy, phân tích contract, benchmark và restore drill. [Báo cáo và liên kết evidence V6.1](MASTER_V6_1_FINAL_REPORT.md)

## V6

[Evidence V6](evidence/master-v6/) có ledger baseline, so sánh artifact, thử nghiệm Hardhat, audit, regression và các phép đo. [Báo cáo candidate](MASTER_V6_FINAL_REPORT.md) ghi trạng thái từng gate. [Mô hình vòng đời](architecture/EVENT_LIFECYCLE.md) liên kết kiểm thử tài chính.

## V5.1 · QR ảnh và camera

[Baseline](evidence/master-v5.1/baseline/commands.json) · [Candidate](evidence/master-v5.1/candidate/commands.json) · [Manifest mã](evidence/master-v5.1/candidate/source.json) · [Danh sách thay đổi](evidence/master-v5.1/changes.json). Các sidecar ZIP nằm cạnh archive.


**Lịch sử V5-QR.** [Phạm vi và kết quả ở thời điểm đó](REVIEW_V5_QR.md). Các mục V5 bên dưới thuộc lần đóng băng trước.

## Nghiệm thu V5

[Command ledger V5](evidence/master-v5/commands.json) · [Danh mục tệp và thay đổi](evidence/master-v5/changes.json) · [Biểu mẫu thiết bị](MANUAL_V5.md). Xem verification và RELEASE_FREEZE bên ngoài ZIP. [Báo cáo V5](MASTER_V5_FINAL_REPORT.md).


V4 lưu [ledger và danh mục SHA-256](evidence/master-v4/latest.json), [manifest thay đổi](evidence/master-v4/changes.json) và [báo cáo hiện hành](MASTER_V4_FINAL_REPORT.md). Giải nén REVIEW để xem cả nguồn lẫn minh chứng, hoặc ghép SOURCE với EVIDENCE. Các đợt trước vẫn giữ thời điểm và phạm vi ban đầu.

Minh chứng V3 được lập chỉ mục riêng trong [ledger V3](evidence/master-v3/latest.json). Danh sách bên dưới giữ nguyên ý nghĩa lịch sử.

Giải nén SOURCE và EVIDENCE vào cùng thư mục để các liên kết tương đối hoạt động. SOURCE có code/tài liệu/UML; EVIDENCE có ảnh, receipt, log, snapshot lịch sử và hướng dẫn phát triển. Không có runtime DB/profile/khóa trong gói.

| Phạm vi | Điểm vào / cách hiểu |
| --- | --- |
| V2 hiện hành | [Ledger](evidence/optimization/latest.json), [index từng file + SHA-256](evidence/optimization/20261114-234712/release-index.json); kết quả test ở FINAL_TEST_REPORT |
| Benchmark API | [Trước](evidence/optimization/20261114-234712/api-before.json), [sau](evidence/optimization/20261114-234712/api-after.json); fixture41 event/12 NFT thật riêng |
| Frontend lab | [Reference](evidence/optimization/20261114-234712/performance-before.json), [after](evidence/optimization/20261114-234712/performance-after.json); reference frontend được lấy sau tối ưu API, không phải baseline toàn hệ thống trước API |
| Dependencies | [Lock diff](evidence/optimization/20261114-234712/dependency-diff.json), [audit dev sau](evidence/optimization/20261114-234712/npm-audit-after.json), [runtime sau](evidence/optimization/20261114-234712/npm-audit-runtime-after.json) |
| Kiểm kê/cleanup | [AST/CLI inventory](evidence/optimization/20261114-234712/code-inventory.json), [thống kê thay đổi](evidence/optimization/20261114-234712/comparison.json), [bảo toàn](evidence/optimization/20261114-234712/preservation.json) |
| 19 ca thiết bị lịch sử | [Results](evidence/manual-acceptance/results.json), [chain verify](evidence/manual-acceptance/final-chain-verification.json); record gốc mô tả ảnh/receipt và giới hạn |
| Bản vá improvement trước V2 | [Ledger](evidence/improvement/latest.json); không cộng vào test V2 |
| Tài liệu/script trước V2 | [Manifest lịch sử](history/pre-v2/manifest.json); snapshot nguyên byte dạng .md.txt/.mjs.txt/.py.txt để không hiểu là tài liệu đang áp dụng |
| Verification đóng gói lịch sử | [dist-submission/verification.json](../dist-submission/verification.json); chỉ lịch sử, không phải hash OPTIMIZED hiện tại |

Index release không tự chứa hash của chính nó; EVIDENCE_MANIFEST.json bao phủ index. Manifest không tự chứa hash của chính manifest; SHA manifest nằm trong sidecar ngoài ZIP. Hash của ZIP hiện tại chỉ đọc ở bộ OPTIMIZED.verification.json/receipt/SHA256SUMS cạnh ZIP. Các verification/hash FINAL cũ nằm nguyên trong lịch sử và không được hiểu là bản hiện hành.

Scanner kiểm tra pattern text, English BIP39 checksum, cấu trúc/CRC PNG và OCR khi --ocr. Không lưu raw OCR. Đây là bằng chứng phạm vi quét thực tế, không bảo đảm toán học với bí mật bị che/mã hóa tùy ý.
