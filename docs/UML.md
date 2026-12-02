# UML NFTicket

## Snapshot tìm kiếm V6.1

```mermaid
sequenceDiagram
    participant A as Yêu cầu A
    participant B as Yêu cầu B
    participant S as EventService
    participant C as EVM RPC
    participant M as MongoDB
    A->>S: Lọc và phân trang
    S->>C: Đọc hash, số và timestamp của head
    S->>C: Đọc số event và các event tại block cố định
    B->>S: Lọc và phân trang đồng thời
    S->>C: Đọc head của yêu cầu B
    Note over S,C: Cùng hash thì B chờ kết quả RPC của A
    S->>C: Kiểm lại hash của block đã đọc
    alt Hash thay đổi
        S-->>A: HTTP 503 CHAIN_CHANGED
        S-->>B: HTTP 503 CHAIN_CHANGED
    else Hash khớp
        S->>M: Đọc metadata cho A
        S->>M: Đọc metadata cho B
        S-->>A: Trang kết quả của A
        S-->>B: Trang kết quả của B
    end
```

V6 bổ sung [state machine](architecture/EVENT_LIFECYCLE.md) và [kế toán escrow](architecture/ESCROW_ACCOUNTING.md). Chuỗi bên dưới áp dụng cho hoàn tiền.

```mermaid
sequenceDiagram
    participant Buyer
    participant Wallet
    participant V2 as EventTicketNFTV2
    participant API
    participant Indexer
    Buyer->>API: Đọc quyền hoàn theo token
    API->>V2: getTicketStatus
    Buyer->>Wallet: Ký claimRefund
    Wallet->>V2: claimRefund(tokenId, recipient)
    V2-->>Wallet: Receipt và TicketRefunded
    Indexer->>V2: Đọc log đã đủ confirmations
    Indexer-->>API: Projection theo deployment scope
    API-->>Buyer: Lịch sử refund
```

Bộ sơ đồ dùng **PlantUML**, không dùng flowchart thay cho UML Use Case. Actor và use case nằm ngoài/trong ranh giới hệ thống đúng vai trò; quan hệ include chỉ dùng cho hành vi cần thiết, extend có điều kiện cụ thể. Mỗi sơ đồ đều đối chiếu với React, REST API và EventTicketNFT hiện tại.

## Danh mục nguồn và ảnh cho báo cáo Word

| # | Sơ đồ | Nguồn PlantUML | SVG | PNG |
| --- | --- | --- | --- | --- |
| 1 | Use Case tổng quát | [Nguồn](uml/src/01-usecase-overview.puml) | [SVG](uml/svg/01-usecase-overview.svg) | [PNG](uml/png/01-usecase-overview.png) |
| 2 | Use Case quản lý sự kiện | [Nguồn](uml/src/02-usecase-event-management.puml) | [SVG](uml/svg/02-usecase-event-management.svg) | [PNG](uml/png/02-usecase-event-management.png) |
| 3 | Use Case mua NFT | [Nguồn](uml/src/03-usecase-buy-nft.puml) | [SVG](uml/svg/03-usecase-buy-nft.svg) | [PNG](uml/png/03-usecase-buy-nft.png) |
| 4 | Use Case QR và check-in | [Nguồn](uml/src/04-usecase-checkin.puml) | [SVG](uml/svg/04-usecase-checkin.svg) | [PNG](uml/png/04-usecase-checkin.png) |
| 5 | Activity mua vé | [Nguồn](uml/src/05-activity-buy.puml) | [SVG](uml/svg/05-activity-buy.svg) | [PNG](uml/png/05-activity-buy.png) |
| 6 | Activity check-in | [Nguồn](uml/src/06-activity-checkin.puml) | [SVG](uml/svg/06-activity-checkin.svg) | [PNG](uml/png/06-activity-checkin.png) |
| 7 | Sequence mua NFT | [Nguồn](uml/src/07-sequence-buy.puml) | [SVG](uml/svg/07-sequence-buy.svg) | [PNG](uml/png/07-sequence-buy.png) |
| 8 | Sequence tạo/xác thực QR EIP-712 | [Nguồn](uml/src/08-sequence-qr-checkin.puml) | [SVG](uml/svg/08-sequence-qr-checkin.svg) | [PNG](uml/png/08-sequence-qr-checkin.png) |
| 9 | Component kiến trúc | [Nguồn](uml/src/09-component.puml) | [SVG](uml/svg/09-component.svg) | [PNG](uml/png/09-component.png) |
| 10 | Activity tạo sự kiện | [Nguồn](uml/src/10-activity-create-event.puml) | [SVG](uml/svg/10-activity-create-event.svg) | [PNG](uml/png/10-activity-create-event.png) |

Ưu tiên SVG khi chèn Word để giữ nét chữ; PNG là lựa chọn tương thích. [render-result.json](uml/render-result.json) ghi thời gian và SHA-256 của ảnh đã xuất. Các ảnh này là sơ đồ kỹ thuật từ nguồn PlantUML, không phải ảnh minh chứng giao dịch.

## Quy tắc phản ánh triển khai

Đợt khôi phục 24/11 đã đối chiếu trang Tổ chức, `MyTickets`, `Checkin`, các route Express và ABI. Sequence mua vé thể hiện cách API liệt kê NFT theo trang và đọc metadata một lần cho mỗi sự kiện khác nhau trong cùng yêu cầu. Sequence QR có hai lần đọc quyền sở hữu ở hai phía của bước ký. Component thể hiện web và API phụ thuộc vào gói shared.

- Admin quản lý ORGANIZER_ROLE; Organizer quản trị event do mình tạo, không có quyền rút event của ví khác chỉ vì là admin.
- Chức năng quản lý không được nối bằng include một cách ngụ ý mọi thao tác sửa/pause/rút đều bắt buộc khi tạo sự kiện.
- BuyTicket mint trong cùng giao dịch; không tồn tại API mint giả sau thanh toán.
- EIP-712 domain ràng buộc chainId/verifyingContract; message gồm tokenId/eventId/nonce/deadline. UI dùng deadline 90 giây, contract có giới hạn proof 120 giây.
- API verify chỉ là preflight. Check-in cần giao dịch của staff và receipt đủ confirmations; contract tự kiểm tra lại và chống dùng hai lần.
- MongoDB giữ metadata/phiên/projection, không là nguồn ownership/used.
- Các nhánh người dùng từ chối, revert và lỗi có trong Activity/Sequence; không thêm refund/cancel/IPFS chưa triển khai.

## Xem các sơ đồ

### Activity tạo sự kiện

![Activity tạo sự kiện](uml/svg/10-activity-create-event.svg)

Đã đối chiếu `CreateEvent.tsx`: draft API → ví ký createEvent → receipt → publish. Nếu publish gián đoạn, retry chỉ đồng bộ metadata, không gửi lại createEvent. Include trong Use Case thể hiện hành vi bắt buộc của quy trình thành công trong NFTicket, không thể hiện thứ tự thời gian; Activity/Sequence mô tả thứ tự đó.

### Use Case tổng quát

![Use Case tổng quát](uml/svg/01-usecase-overview.svg)

### Quản lý sự kiện

![Use Case quản lý](uml/svg/02-usecase-event-management.svg)

### Mua vé NFT

![Use Case mua NFT](uml/svg/03-usecase-buy-nft.svg)

### QR và check-in

![Use Case check-in](uml/svg/04-usecase-checkin.svg)

### Activity mua vé

![Activity mua vé](uml/svg/05-activity-buy.svg)

### Activity check-in

![Activity check-in](uml/svg/06-activity-checkin.svg)

### Sequence mua NFT

![Sequence mua NFT](uml/svg/07-sequence-buy.svg)

### Sequence QR EIP-712

![Sequence QR](uml/svg/08-sequence-qr-checkin.svg)

### Component

![Component](uml/svg/09-component.svg)

## Xuất lại

Máy có Java: đặt JAVA_HOME và chuẩn bị PlantUML jar trong `.cache/audit-tools/plantuml.jar`, rồi chạy `npm run uml:render`. Renderer cũng nhận Java Android OpenJDK 21.0.8 đã có trên máy Windows này. Đợt 14/11 dùng Java hiện có và PlantUML MIT 1.2026.10 tải chính thức, đối chiếu SHA-256 `30a66b81a16127fd3ec560992f31964fe9ae3f1233c614ef4558a4558a21489e`; đủ 10 SVG + 10 PNG được render và xác minh local. `render-result.json` ghi hash từng ảnh. Jar/Java là công cụ tái tạo, không đưa vào ZIP source.

Nếu chưa có Java, chuẩn bị Java phù hợp trên máy kiểm thử trước khi render. Script `setup-audit-tools.mjs` có khả năng tải portable tool, nhưng không cần chạy trên máy hiện tại. Tùy chọn `--server` là khả năng của script từ đợt cũ; **không dùng trong master audit này** theo yêu cầu không gửi dữ liệu ra ngoài. Các ảnh mới đều được render local.

Tham khảo ký pháp: [PlantUML Use Case](https://plantuml.com/use-case-diagram), [Activity](https://plantuml.com/activity-diagram-beta), [Sequence](https://plantuml.com/sequence-diagram), [Component](https://plantuml.com/component-diagram).
