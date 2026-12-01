# NFTicket V5.1 · Báo cáo cuối

## 1. Kết quả chính

Đã kiểm thử luồng Buyer xuất PNG → Staff nhập đúng file → preflight → giao dịch → receipt → nonce/used → đối chiếu duy nhất một dòng confirmed → nhập lại ảnh. Bản này phục vụ demo Hardhat local. Tình trạng bảo mật và thiết bị được đánh giá riêng.

## 2. Đối chứng V5-QR

Sao lưu ZIP V5-QR trước khi chỉnh sửa. Nguồn V5-QR: `cc8361ae0d4c1935cfddaaee5bfeb045a81eea32f28dcede11b7e1569226e3cb`. Nguồn V5 trước QR: `aa77c1d72853f84d9fd6593bfdbfc41b2dcb00fa0a05f5aa4b1116c828aa4d3b`. Checkout độc lập chạy lại 157 lượt ca; không mượn kết quả cũ. [Lệnh baseline](evidence/master-v5.1/baseline/commands.json).

## 3. Phát hiện và sửa

| Mức | Vị trí và điều kiện | Ảnh hưởng và cách kiểm |
|---|---|---|
| Medium | Checkin.tsx, readQrImage và CameraScanner cũ. Hàm decode hoàn thành sau khi đổi nguồn | Callback có thể điền proof cũ. V5.1 hủy quyền cập nhật, tách canvas mỗi tác vụ và dừng track nhận muộn. E2E giữ decode và quyền camera rồi đổi nguồn. |
| Medium | Checkin.tsx, thu ảnh nén chỉ kiểm dung lượng | Suy luận từ thư viện cấp canvas theo kích thước tự nhiên. Nay đọc header, kiểm chiều và số pixel trước raster; test header kích thước lớn an toàn. |
| Low | MyTickets.tsx, downloadQr không bắt lỗi export và chỉ xét thời gian | Nay đọc trạng thái vé lại, kiểm canvas hiện hành, owner, nonce, event và deadline; lỗi tải có thể thử lại. |
| Evidence | browser-test.ts nạp lại JSON trước giao dịch | Thay bằng chính PNG từ Download, đối chiếu receipt và history ở hai browser mode. |

Lỗi đọc QR được tái hiện trên ảnh đầu vào hợp lệ ở bốn tỉ lệ. Thử lại với góc xoay 10° và nền trắng trong cùng ngân sách canvas đã đọc lại được cả bốn. Ảnh gây lỗi là fixture sai mạng: đọc được dữ liệu vẫn phải bị bước xác minh từ chối. [Fixture chẩn đoán](evidence/master-v5.1/diagnostics/encoder-case.png). Thử nghiệm API canvas bị lỗi export cho thấy lần tải lại thành công và đúng tên token.

## 4. Tải PNG

Tên file theo tokenId, canvas 650 px ở DPR 1, hiển thị 260 px, quiet zone bốn module, nền sáng, mã tối, kiểm tra trước xuất file. Tải lại ảnh không gia hạn proof. Mạng hoặc ví thay đổi làm thay modal. Blockchain vẫn có thể thay đổi ngay sau lần kiểm tra.

## 5. Nhập ảnh

PNG/JPEG/WebP tĩnh, tối đa 10 MiB, 8192 px/chiều, 24 triệu pixel; giới hạn tương ứng khoảng 96 MB bitmap RGBA trước overhead. Canvas dùng để decode thu về tối đa 2400 px/chiều. Đây là ngân sách ứng dụng, không phải đảm bảo giới hạn bộ nhớ trình duyệt. Phân biệt lỗi tệp, sai định dạng, dung lượng, độ phân giải, ảnh trắng, JSON/schema và lỗi proof. Không gửi ảnh tới server.

## 6. Scanner lifecycle

Camera dùng MediaStream riêng, một vòng decode nối tiếp; cleanup dừng track, tháo video, hủy timer và bỏ callback trả muộn. Ảnh dùng Object URL riêng và thu hồi trong finally. Mỗi lựa chọn vô hiệu lượt trước bằng AbortController, serialize decode và chặn cập nhật stale. Timeout UI 15 giây không cưỡng bức dừng decoder đang chạy. Test camera tổng hợp kiểm track ended khi quyền được cấp sau chuyển mode. Một lượt độc lập đọc PNG qua MediaStream tổng hợp đến callback rồi kiểm track dừng; phép đo canvas 650 px và ảnh gần giới hạn 4800×4800 có thời gian export/decode cho từng mẫu. Hai PNG thật kích thước 8193×8 và 5000×5000 bị chặn trước khi decode. [Dữ liệu đo](evidence/master-v5.1/diagnostics/camera-and-resource.json).

Một lần đo trong Chromium trên máy A, từ canvas đã có pixel. Cột export đo riêng thao tác xuất PNG, không gồm ký ví và gọi API. Decode dùng file nêu ở cột định dạng. Chưa đo peak RAM hoặc phân vị độ trễ.

| Ảnh (px) | Định dạng | Byte | Export PNG (ms) | Decode (ms) |
|---|---|---:|---:|---:|
| 650 × 650 | image/png | 45829 | 6.7 | 15.4 |
| 650 × 650 | image/jpeg | 160051 | 8.8 | 15.4 |
| 650 × 650 | image/webp | 45708 | 6.9 | 18.9 |
| 4800 × 4800 | image/png | 1477094 | 193 | 309.9 |

## 7. Xác minh proof

Camera, ảnh và JSON đi qua cùng nhánh verify. API so event, domain, owner, nonce, deadline và Staff; contract kiểm lại khi khai thác block. Chỉ receipt status=1 mới cho success. Đổi input/event xóa verified và tăng generation. Check-in verify lại ngay trước gửi.

## 8. QR E2E

[Danh sách assertion quan sát và kết quả](evidence/master-v5.1/results.json). [PNG/JPEG/WebP, proof lỗi và receipt dev](evidence/master-v5.1/candidate/fixtures/dev) · [Fixture production](evidence/master-v5.1/candidate/fixtures/built). Hai context ví thử trên EVM thật xác minh cùng ảnh; chỉ một check-in được chấp nhận. Hai context dùng ví Staff #2 và ví Organizer #0 được phép kiểm vé. Đây là browser tự động. Test luồng ảnh hợp lệ không điền lại JSON trước check-in.

## 9. Regression

Baseline {'contract': 32, 'api': 40, 'web': 6, 'preflight': 2, 'release': 7, 'browserDev': 35, 'browserBuilt': 35}; candidate {'contract': 32, 'api': 40, 'web': 6, 'preflight': 2, 'release': 7, 'browserDev': 45, 'browserBuilt': 45}. Tổng mới **177** theo suite/mode. Lượt repeat/integration/demo không cộng trùng. Log chẩn đoán có exit khác 0 trước khi chốt: types (types-1795880182.log), dev (dev-1795880565.log), lint (lint-1795880678.log), dev (dev-1795880711.log), dev (dev-1795880852.log), dev (dev-1795881135.log), build (build-1795914915.log). Một lần build trả lỗi ghi tệp khi hai lượt biên dịch dùng chung thư mục xuất. Lượt build tuần tự trên cùng fingerprint và build sạch từ ZIP được kiểm riêng. Các lượt phát triển đầu tiên phát hiện trùng tên biến, ESLint bắt alias this, SVG fixture thiếu XML namespace, callback Playwright giữ helper của transpiler, lỗi đọc QR dày và thời điểm gửi giao dịch cạnh tranh. Đối chiếu mã băm source của từng lượt trong ledger. [Commands](evidence/master-v5.1/candidate/commands.json).

## 10. Process acceptance

Ba lượt trên fingerprint `1cc18443ece5c5089c8552b11c1a97357f453e7f9b8a0119c0761169aee0e1c8` đối chiếu projection trước và sau restart. Request bị trì hoãn trả 200 khi drain, exit 0; deadline đóng kết nối, exit 1. Offline Mongo cho readiness 503. Windows dùng IPC kích hoạt listener SIGTERM/SIGINT; thời gian restartAndDrainMs bao gồm restart. Dữ liệu fixture xác định phạm vi phép đo.

## 11. Dependency security

Full audit {'info': 0, 'low': 1, 'moderate': 3, 'high': 8, 'critical': 0, 'total': 12}; production {'info': 0, 'low': 0, 'moderate': 0, 'high': 0, 'critical': 0, 'total': 0}. Xem [full](evidence/master-v5.1/audit.json), [production](evidence/master-v5.1/prod.json), [nguồn advisory](evidence/master-v5.1/upstream.json). Hardhat/Zod còn cảnh báo trên đồ thị dev; không coi các package lan truyền là các lỗi sản phẩm độc lập. QR dùng html5-qrcode và qrcode.react hiện hữu; audit có hay không báo tên gói là thông tin theo thời điểm, không chứng minh an toàn tuyệt đối. Hardhat công bố phụ thuộc Zod ^3.23.8 trong metadata phiên bản đã tra. Bản vá advisory Zod bắt đầu ở 4.6.6; cần upstream tương thích trước khi cập nhật nhánh dev. Theo dõi npm explain và chạy lại build/contracts/E2E sau cập nhật. Giới hạn công cụ phát triển ở máy demo nội bộ. Chủ dự án quyết định chấp nhận rủi ro.

## 12. Tương thích

Đối chiếu SHA của Solidity, ABI canonical, bytecode biên dịch mới, runtime bytecode, EIP-712/shared, schema Mongo và deployment gốc với V5. API và backend trùng byte. [Các SHA](evidence/master-v5.1/results.json).

## 13. Thiết bị thật

MetaMask Extension, webcam, mobile, mất mạng thật, Sepolia và HTTPS: NOT TESTED trên V5.1. Phép thử hai nhân viên trên cặp máy đã khai báo đang BLOCKED do B chưa cài được ví. Human signoff NOT TESTED. Không ký thay người dùng. [Ca và cách thu evidence](MANUAL_V5.md).

## 14. Tài liệu

[Demo](DEMO_README.md), [Q&A](defense/TECHNICAL_QA.md), [UML check-in cập nhật](uml/v5.1); sơ đồ lịch sử giữ nguyên ở vị trí các evidence trước tham chiếu.

## 15. Changed files

[Inventory](evidence/master-v5.1/changes.json). Các thay đổi mã: apps/web/src/components/QrCamera.tsx, apps/web/src/lib/qrImage.ts, apps/web/src/pages/Checkin.tsx, apps/web/src/pages/MyTickets.tsx, scripts/browser-test.ts, scripts/qr-browser.ts. Không xóa hoặc di chuyển dữ liệu dự án để đóng gói.

## 16. Toàn vẹn

[Manifest mã đã thử](evidence/master-v5.1/candidate/source.json) cùng raw logs có UTC, cwd, exit code và digest. Evidence sau chạy dùng deployment thử đã đóng. Mỗi ZIP có manifest per-file. Verification bên ngoài ghi scan text/ảnh và clean rebuild.

## 17. Phát hành

DEMO, SOURCE, EVIDENCE, REVIEW và DEFENSE có receipt và checksum ngoài ZIP. Gói FINAL-HANDOFF có SHA bên ngoài. Đọc NFTicket-verification-V5.1.json để biết lệnh clean install/build/test thật từ ZIP. Trường release của báo cáo này chờ sidecar để tránh tự tham chiếu.

## 18. Giới hạn

Không nhận diện danh tính người cầm ảnh, nên QR còn hạn có thể bị chia sẻ. Dùng một QR mỗi ảnh; có nhiều mã thì không có quy tắc chọn mã theo ý người dùng. Thời gian thiết bị/RPC, camera thực và browser UX ảnh hưởng kết quả. Giữ benchmark backend V4/V5 là lịch sử; chưa đo scalability production.

## 19. Freeze

Thời điểm chốt mã ứng viên UTC 2026-11-29T01:22:11.440832+00:00. Không có Git commit. Manifest mã loại bỏ tài liệu, evidence, cache, node_modules và archive để không tự tham chiếu. RELEASE_FREEZE.json ở REVIEW và ngoài ZIP. Sau freeze cần yêu cầu thay đổi mới.

## 20. Quyết định

A/B/G PASS trong phạm vi local, C HOLD, E NOT TESTED. D/F phụ thuộc kiểm chứng sau nén. Demo local READY khi D đạt; nộp có điều kiện vì gate C và signoff còn mở. Không tuyên bố đạt production.
