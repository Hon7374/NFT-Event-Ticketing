# Đối chiếu nghiệm thu EPU — NFTicket V2

Sản phẩm giữ đủ 12 chức năng yêu cầu; không thêm refund/marketplace/IPFS hoặc đổi kiến trúc vượt học phần.123/123 lượt regression mới PASS và typecheck/ESLint/compile/build sạch; số test lấy stdout, không mặc định 116. [Báo cáo lệnh](FINAL_OPTIMIZATION_TEST_REPORT.md), [cleanup](CLEANUP_REPORT.md), [so sánh](OPTIMIZATION_COMPARISON.md).

| # | Chức năng | Bằng chứng kỹ thuật | Đánh giá |
| --- | --- | --- | --- |
| 1 | Quản lý sự kiện | UI create/draft→tx→publish; API quyền/publish receipt | Đạt trong phạm vi kỹ thuật đã test |
| 2 | Phân quyền | AccessControl + auth scope/nonce; grant/revoke và staff event | Đạt trong phạm vi kỹ thuật đã test |
| 3 | Kết nối MetaMask | Bridge V2 connect/account/network, extension thật thuộc19 ca lịch sử | Đạt trong phạm vi kỹ thuật đã test |
| 4 | Mua ETH test | UI + API real EVM exact payment/revert | Đạt trong phạm vi kỹ thuật đã test |
| 5 | Mint ERC-721 | Atomic buy/mint; ownerOf/Transfer/balance/URI assertions | Đạt trong phạm vi kỹ thuật đã test |
| 6 | NFT đang sở hữu | Owner API batch + UI poll giữ vé/đổi ví | Đạt trong phạm vi kỹ thuật đã test |
| 7 | QR EIP-712 | Typed data/nonce/deadline + mutex/reject/retry | Đạt trong phạm vi kỹ thuật đã test |
| 8 | Xác thực QR | API preflight không tiêu vé, chữ ký/domain/expiry | Đạt trong phạm vi kỹ thuật đã test |
| 9 | Check-in | Staff tx + receipt + confirmed projection; camera thật lịch sử | Đạt trong phạm vi kỹ thuật đã test |
| 10 | Ngăn dùng hai lần | Used/nonce/replay + hai tx cạnh tranh thật EVM | Đạt trong phạm vi kỹ thuật đã test |
| 11 | Thống kê/doanh thu | Dashboard đối chiếu chain; withdraw receipt, DB projection | Đạt trong phạm vi kỹ thuật đã test |
| 12 | Lịch sử giao dịch | Admin/check-in history, loading/error/retry và confirmed logs | Đạt trong phạm vi kỹ thuật đã test |

UI có7 route; thống kê và lịch sử là phần trong Quản trị, nên9 chức năng giao diện không đòi9 route riêng. Desktop/mobile390/tablet768, các route/chức năng/dialog/keyboard/search/polling/errors được browser kiểm tra.17 ảnh production mới là bridge/EVM thật, không giả làm ảnh MetaMask/camera mới.10 UML src/SVG/PNG giữ hash; actor/sequence/component vẫn khớp luồng hiện tại, API optimization không đổi giao thức mô tả.

## Hoàn tất và giới hạn

Đã xử lý hai rủi ro P1 vận hành bằng runner không ghi đè lịch sử và paired release. API giảm RPC/query theo đo lab, toolbox dư được bỏ, 15 tài liệu chuẩn nhất quán, 284 evidence gốc + 34 bản lịch sử đúng hash. Không đổi Mongo/chain gốc, Solidity, ABI, EIP-712, schema, QR/scanner frontend hoặc bằng chứng cũ. Không phát hiện P0/P1 sản phẩm mở trong phạm vi đã kiểm tra.

| Còn lại | Trạng thái / ảnh hưởng |
| --- | --- |
| Hai người thao tác độc lập | NOT TESTED; cần ký [checklist](HUMAN_SIGNOFF.md), không phải lỗi nghiệp vụ đã chứng minh |
| Chrome cá nhân | NOT TESTED, không có connector hiện tại;403 chỉ lịch sử; người dùng thao tác theo MANUAL_ACCEPTANCE |
| Camera/14 MetaMask chạy lại toàn bộ V2 | NOT TESTED;19 technical PASS lịch sử không đổi, mã QR/scanner/protocol không đổi; E2E bridge mới đã chạy |
| Advisory toolchain |18 (8 high/9 moderate/1 low) chỉ dev graph; runtime 0; exposure/reason giữ version ở audit |
| QR bị sao chép trước khi hết hạn | Giới hạn thiết kế; cần staff kiểm soát người vào cổng, không tuyên bố chống copy tuyệt đối |
| Metadata tập trung / indexer một writer | Giới hạn MVP; giữ endpoint metadata và một writer/scope, chưa đánh giá phân tán/tải lớn |
| Sepolia/public/mainnet/kiểm toán độc lập | NOT TESTED, ngoài bản nghiệm thu local |

Đủ cơ sở kỹ thuật để trình diễn/nghiệm thu học phần local trong phạm vi công bố. Không đánh 100% human signoff hoặc production-ready/mainnet-safe. Kịch bản 10–15 phút ở [DEMO_SCRIPT](DEMO_SCRIPT.md). Kiểm chứng ZIP cụ thể và clean build từ ZIP cuối nằm trong sidecar OPTIMIZED.verification.json bên ngoài ZIP; tài liệu bên trong không tự chứa hash của chính gói.
