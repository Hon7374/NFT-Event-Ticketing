# NFTicket V6.3.1 · Sơ đồ bảo vệ

![Sơ đồ quản trị khiếu nại V4](nfticket-v4.png)

## Use case

```mermaid
flowchart LR
  A[Admin] --> Grant[Cấp và thu hồi Organizer]
  O[Organizer] --> Event[Tạo sự kiện và gán Staff]
  O --> Revenue[Quyết toán và rút phần doanh thu]
  B[Buyer] --> NFT[Mua vé, xem NFT và ký QR]
  B --> Refund[Khiếu nại và nhận khoản hoàn]
  S[Staff] --> Checkin[Kiểm tra QR và xác nhận vào cổng]
  C[Trọng tài Safe] --> Court[Đọc hồ sơ, duyệt và thực thi quyết định 2/3]
```

## Class diagram

```mermaid
classDiagram
  class EventTicketNFTV4 {
    +openDispute(eventId, tokenId, evidenceHash)
    +resolveDispute(eventId, refundBps, decision)
    +getGovernancePhase(eventId)
  }
  class EventTicketDisputeCore {
    +claimRefund(tokenId, recipient)
    +finalizeEvent(eventId)
  }
  class ChainService
  class Indexer
  EventTicketDisputeCore <|-- EventTicketNFTV4
  Indexer --> ChainService : đọc log từ deployment
```

## Activity kiểm tra vé

```mermaid
flowchart TD
  Load[Staff chọn sự kiện được gán] --> Read[Nhập proof hoặc quét ảnh QR]
  Read --> Verify{Proof và quyền hiện tại hợp lệ?}
  Verify -->|Có| Submit[Ký giao dịch check-in]
  Verify -->|Không| Retry[Hiển thị lỗi hoặc nhập lại]
  Submit --> Receipt{Receipt thành công?}
  Receipt -->|Có| Admitted[Hiển thị xác nhận và lịch sử]
  Receipt -->|Không| Retry
```

## Sequence xử lý khiếu nại

```mermaid
sequenceDiagram
  actor Buyer
  participant Web
  participant API
  participant DB as MongoDB
  participant V4 as NFTicket V4
  participant Safe as Safe 2/3
  actor Court as Trọng tài
  Buyer->>Web: Gửi nội dung và ảnh tùy chọn
  Web->>API: Lưu bằng chứng qua session
  API->>DB: Ghi theo scope, event và token
  API-->>Web: Hash cam kết
  Web->>V4: openDispute kèm hash đã ký
  Court->>Web: Xem hồ sơ và phê duyệt
  Web->>API: Đọc bằng chứng qua quyền Safe owner
  API-->>Web: Bằng chứng đã đối chiếu commitment
  Web->>Safe: Gửi quyết định với hai chữ ký
  Safe->>V4: resolveDispute
  Buyer->>V4: claimRefund nếu có quyền nhận
```

## State machine sau sự kiện

```mermaid
stateDiagram-v2
  [*] --> Ongoing
  Ongoing --> DisputeWindow : đến eventEnd
  DisputeWindow --> SettlementAvailable : hết cửa sổ và không có hồ sơ
  DisputeWindow --> Disputed : hết cửa sổ và có hồ sơ
  SettlementAvailable --> Finalized : quyết toán
  Disputed --> RefundAvailable : quyết định có hoàn hoặc fallback quá hạn
  Disputed --> Resolved : quyết định 0 bps và có doanh thu rút được
  RefundAvailable --> Resolved : hết nghĩa vụ hoàn và còn doanh thu
  RefundAvailable --> Finalized : hết nghĩa vụ hoàn và doanh thu
  Resolved --> Finalized : rút hết doanh thu
```

## Component và deployment local

```mermaid
flowchart LR
  subgraph Chrome
    Wallet[Ví EIP-1193]
    Web[Web 5173]
    Web --> Wallet
  end
  subgraph Host[Máy chạy demo]
    API[Express API 4000]
    DB[(MongoDB loopback)]
    Hardhat[Hardhat RPC 8545 · 31337]
    API --> DB
    API --> Hardhat
  end
  Web -->|Session và dữ liệu| API
  Wallet -->|RPC localhost| Hardhat
```

## Database diagram

Các đường dưới đây thể hiện liên hệ logic theo scope và eventId. MongoDB dùng index, không khai báo foreign key giữa các collection.

```mermaid
erDiagram
  EVENT ||..o{ TRANSACTION_LOG : "scope và eventId"
  EVENT ||..o{ CHECKIN_LOG : "scope và eventId"
  EVENT ||..o{ DISPUTE_EVIDENCE : "scope và eventId"
  EVENT {
    string metadataId UK
    string scope "khóa ghép với eventId khi đã gắn event"
    string eventId
  }
  TRANSACTION_LOG {
    string scope "khóa ghép với transactionHash và logIndex"
    string transactionHash
    number logIndex
    string eventId
    string tokenId
  }
  CHECKIN_LOG {
    string scope "khóa ghép với transactionHash và logIndex nếu có hash"
    string transactionHash
    number logIndex
    string eventId
    string tokenId
  }
  DISPUTE_EVIDENCE {
    string scope "khóa ghép với eventId và tokenId"
    string eventId
    string tokenId
    string commitment
  }
```

[Solidity V4](../../packages/contracts/contracts/EventTicketNFTV4.sol) · [MongoDB models](../../apps/api/src/models/index.ts) · [Governance API](../../apps/api/src/controllers/governance.ts) · [Indexer](../../apps/api/src/services/indexer.ts)
