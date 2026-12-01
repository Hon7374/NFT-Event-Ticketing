# Kết quả kiểm thử NFTicket

Đợt ngày 27/11 có số liệu độc lập trong [Master V3](MASTER_V3_FINAL_REPORT.md).

## Khôi phục ngày 24/11/2026

Bản ghi chi tiết gồm UTC, lệnh, exit code, thời lượng và SHA-256 log ở [báo cáo khôi phục](FINAL_RESTORATION_TEST_REPORT.md) và [ledger kiểm thử](evidence/restoration/20261124T005142Z/workspace-final/commands.json). Chạy trên checkout sạch riêng với MongoDB và Hardhat EVM riêng.

- Smart Contract: 32/32 PASS.
- API: 31/31 PASS (28 integration MongoDB/EVM và 3 scheduling/read-count).
- Frontend unit: 6/6 PASS.
- Browser E2E development: 27/27 PASS.
- Browser E2E production: 27/27 PASS.
- Demo preflight unit: 2/2 PASS.
- Release checks: 5/5 PASS.
- Build, typecheck, ESLint, dependency tree, Hardhat plugin resolution và demo: exit code 0.

**Tổng cộng: 130/130 assertion PASS.** Demo cô lập deploy contract trên chain 31337, seed ba sự kiện và xác nhận Chromium thấy ba thẻ từ bản production.

Lần chạy API sơ bộ đạt 30/31 do request sau bài outage MongoDB nhận 503 thoáng qua khi dịch vụ khôi phục. Outage test được chuyển xuống cuối suite; lần chạy hoàn chỉnh sau đó đạt 31/31. Hai lần chạy cùng log được giữ lại.

## Kiểm thử thiết bị thủ công

Các hồ sơ cũ cho 14 ca MetaMask và 5 ca camera vẫn được giữ nguyên theo hash; lượt này không kiểm tra lại extension MetaMask hay camera vật lý. E2E dùng EIP-1193 provider thử nghiệm. Signoff hai người và kiểm thử thiết bị mới: **NOT TESTED**. Xem [checklist nghiệm thu](MANUAL_ACCEPTANCE.md).

## Archive

Trạng thái giải nén, manifest, clean rebuild, SHA-256, dung lượng và scan nằm trong `NFTicket-verification.json`, `NFTicket-acceptance.json` và `NFTicket-FINAL-HANDOFF-REPORT.md` bên cạnh các ZIP trong thư mục release được trỏ bởi `dist-submission/restoration-latest.json`.
