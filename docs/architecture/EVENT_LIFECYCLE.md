# Vòng đời sự kiện

```mermaid
stateDiagram-v2
    [*] --> Upcoming
    Upcoming --> SaleOpen: đến giờ bán
    SaleOpen --> SoldOut: hết sức chứa
    SaleOpen --> SaleClosed: đóng bán hoặc tạm dừng
    SoldOut --> SaleClosed: hết giờ bán
    SaleClosed --> SaleOpen: mở lại trong thời hạn
    SaleClosed --> Ongoing: đến giờ tổ chức
    Ongoing --> Completed: sau eventEnd
    Upcoming --> Cancelled: Organizer trước giờ mở check-in
    SaleOpen --> Cancelled: Organizer trước giờ mở check-in
    SoldOut --> Cancelled: Organizer trước giờ mở check-in
    SaleClosed --> Cancelled: Organizer trước giờ mở check-in
```

Vé có thể check-in từ một giờ trước `eventStart`. Cửa sổ check-in và trạng thái bán là hai điều kiện độc lập. `COMPLETED` là trạng thái thời gian. Chỉ sau `finalizeEvent` doanh thu mới có thể rút. Event hủy giữ NFT và chỉ thực hiện hoàn theo từng vé. [Điều kiện, actor và hệ quả](REFUND_POLICY.md).
