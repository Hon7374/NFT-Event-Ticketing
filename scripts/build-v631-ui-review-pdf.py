from __future__ import annotations

import json
import os
import hashlib
from pathlib import Path

import fitz
from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / "docs/evidence/v6.3.1-polish"
SHOTS = Path(os.environ.get("NFTICKET_V4_SCREENSHOTS", EVIDENCE / "screenshots-final-built"))
MANIFEST = SHOTS / "screenshot-manifest.json"
OUTPUT = Path(os.environ.get("NFTICKET_REVIEW_PDF", EVIDENCE / "NFTicket-UI-UX-FINAL-REVIEW-V6.3.1.pdf"))
FONT = Path("C:/Windows/Fonts/arial.ttf")
FONT_BOLD = Path("C:/Windows/Fonts/arialbd.ttf")

PAGES = [
    ("Visitor · Trang chủ desktop", ["v4-visitor-home-desktop"]),
    ("Visitor · Trang chủ mobile", ["v4-visitor-home-mobile"]),
    ("Visitor · Khám phá sự kiện", ["v4-visitor-discovery"]),
    ("Visitor · Chi tiết sự kiện và mua vé", ["v4-visitor-event-detail"]),
    ("Buyer · Giao dịch mua đang chờ receipt", ["v4-buyer-purchase-pending"]),
    ("Buyer · Mua vé thành công", ["v4-buyer-purchase-success"]),
    ("Buyer · Ví vé số", ["v4-buyer-ticket-wallet"]),
    ("Buyer · QR EIP-712", ["v4-buyer-qr"]),
    ("Buyer · Chuyển nhượng NFT", ["v4-buyer-transfer"]),
    ("Người mua · Hoàn tiền do hủy sự kiện", ["v4-buyer-cancel-refund"]),
    ("Người mua · Hoàn toàn bộ sau phân xử", ["v4-buyer-full-refund"]),
    ("Người mua · Hoàn tiền khi hết hạn phân xử", ["v4-buyer-timeout-refund"]),
    ("Người mua · Gửi khiếu nại", ["v4-buyer-dispute"]),
    ("Trọng tài · Danh sách hồ sơ", ["v4-arbitrator-case-list"]),
    ("Trọng tài · Đọc bằng chứng riêng", ["v4-arbitrator-evidence-review"]),
    ("Trọng tài · Đề xuất phân xử", ["v4-arbitrator-resolution-proposal"]),
    ("Buyer · Claim hoàn tiền một phần", ["v4-buyer-partial-refund"]),
    ("Admin · Tổng quan hệ thống", ["v4-admin-dashboard"]),
    ("Quản trị · Trước khi cấp quyền nhà tổ chức", ["v4-admin-organizer-management"]),
    ("Quản trị · Xác nhận cấp quyền nhà tổ chức", ["v4-admin-grant"]),
    ("Quản trị · Xác nhận thu hồi quyền nhà tổ chức", ["v4-admin-revoke"]),
    ("Admin · Quản lý sự kiện", ["v4-admin-events"]),
    ("Admin · Lịch sử giao dịch", ["v4-admin-transactions"]),
    ("Organizer #3 · Dashboard độc lập", ["v4-organizer-dashboard"]),
    ("Organizer #3 · Tạo sự kiện", ["v4-organizer-create-event"]),
    ("Nhà tổ chức #3 · Quản lý tài chính sự kiện", ["v4-organizer-event-management"]),
    ("Nhà tổ chức #3 · Quyết toán và rút doanh thu", ["v4-organizer-settlement"]),
    ("Nhân viên #2 · Máy quét trên điện thoại", ["v4-staff-scanner-mobile"]),
    ("Nhân viên #2 · Sẵn sàng quét vé", ["v4-staff-scanner"]),
    ("Nhân viên #2 · Check-in đang chờ xác nhận", ["v4-staff-checkin-pending"]),
    ("Nhân viên #2 · Check-in đã ghi nhận", ["v4-staff-checkin"]),
    ("Nhân viên #2 · Từ chối mã QR đã dùng", ["v4-staff-duplicate-rejected"]),
    ("Trọng tài · Một lượt duyệt", ["v4-arbitrator-single-approval"]),
    ("Trọng tài · Đủ hai lượt duyệt, chờ thực thi", ["v4-arbitrator-quorum"]),
    ("Trọng tài · Quyết định đã thực thi", ["v4-arbitrator-resolution"]),
]

PAGE_W, PAGE_H = 842, 595
NAVY = (0.12, 0.16, 0.27)
PURPLE = (0.31, 0.28, 0.81)
INK = (0.20, 0.24, 0.33)
MUTED = (0.39, 0.43, 0.51)
LINE = (0.88, 0.90, 0.93)
PALE = (0.96, 0.97, 0.99)


def clean(value: object, fallback: str = "—") -> str:
    if value is None or value == "":
        return fallback
    if isinstance(value, list):
        return " · ".join(str(item) for item in value if item) or fallback
    return str(value)


def fitted_rect(image_path: Path, box: fitz.Rect) -> fitz.Rect:
    with Image.open(image_path) as image:
        width, height = image.size
    scale = min(box.width / width, box.height / height)
    scaled_width, scaled_height = width * scale, height * scale
    return fitz.Rect(
        box.x0 + (box.width - scaled_width) / 2,
        box.y0 + (box.height - scaled_height) / 2,
        box.x0 + (box.width + scaled_width) / 2,
        box.y0 + (box.height + scaled_height) / 2,
    )


def text(page: fitz.Page, value: str, rect: fitz.Rect, size: float = 8, color=MUTED, bold: bool = False) -> None:
    page.insert_textbox(
        rect,
        value,
        fontname="ReviewBold" if bold else "Review",
        fontsize=size,
        color=color,
        lineheight=1.2,
        overlay=True,
    )


def add_image(page: fitz.Page, entry: dict, cell: fitz.Rect) -> None:
    deployment = entry['deploymentScope']
    viewport = entry['viewport']
    details = [
        f"Vai trò: {entry['actor']} · Ví: {clean(entry.get('wallet'))}",
        f"Đường dẫn: {entry['route']} · Màn hình {viewport['width']} × {viewport['height']} · Hợp đồng V{entry['contractVersion']}",
        f"Hợp đồng: {deployment['address']} · Safe: {deployment['court']}",
        f"Hardhat instance: {deployment['instanceId']}",
    ]
    if entry.get('eventId') or entry.get('ticketId'):
        details.append(f"Sự kiện: {clean(entry.get('eventId'))} · Vé: {clean(entry.get('ticketId'))}")
    if entry.get('transactionHash'):
        receipt = {1: 'đã xác nhận', 0: 'thất bại', 'pending_at_capture': 'đang chờ lúc chụp'}
        details.append(f"Giao dịch: {entry['transactionHash']} · {clean(entry.get('transactionType'))} · {receipt.get(entry.get('receiptStatus'), '—')}")
    if entry.get('safeTxHash'):
        details.append(f"Hash đề xuất Safe: {entry['safeTxHash']}")
    capture = 'Vùng thành phần' if entry.get('captureType') == 'component' else 'Viewport'
    details.append(f"{capture} · Test {entry['testId']} · SHA-256 ảnh {entry['imageFingerprint'][:16]}…")
    observed = ' '.join(clean(entry['actualState']).split())
    details += [f"Kỳ vọng: {entry['expectedState']}", f"Quan sát: {observed[:205]}"]
    meta_top = cell.y1 - 156
    page.draw_rect(fitz.Rect(cell.x0, meta_top, cell.x1, cell.y1), fill=PALE, width=0)
    y = meta_top + 6
    for line in details:
        line_height = 21 if len(line) > (110 if cell.width < 600 else 145) else 11
        text(page, line, fitz.Rect(cell.x0 + 7, y, cell.x1 - 7, y + line_height + 2), 7.5, INK)
        y += line_height
    image_path = SHOTS / entry['viewportFilename']
    image_box = fitz.Rect(cell.x0, cell.y0, cell.x1, meta_top - 8)
    page.insert_image(fitted_rect(image_path, image_box), filename=str(image_path), keep_proportion=True)


def verify_images(entries: dict) -> None:
    fingerprints = {}
    for _, names in PAGES:
        for name in names:
            entry = entries[name]
            path = SHOTS / entry['viewportFilename']
            if hashlib.sha256(path.read_bytes()).hexdigest() != entry['imageFingerprint']:
                raise ValueError(f"Screenshot SHA-256 differs from manifest: {name}")
            with Image.open(path) as source:
                image = source.convert('RGB')
                digest = hashlib.sha256(str(image.size).encode() + image.tobytes()).hexdigest()
            if digest in fingerprints:
                raise ValueError(f"Duplicate evidence pixels: {fingerprints[digest]} and {name}")
            fingerprints[digest] = name


def main() -> None:
    if not FONT.is_file() or not FONT_BOLD.is_file():
        raise FileNotFoundError("Arial font files are required to render Vietnamese metadata.")
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    entries = {Path(row["filename"]).stem: row for row in manifest if row.get("filename")}
    missing = sorted({name for _, names in PAGES for name in names if name not in entries})
    if missing:
        raise ValueError("Manifest is missing screenshot metadata for: " + ", ".join(missing))

    verify_images(entries)
    doc = fitz.open()
    for page_no, (title, names) in enumerate(PAGES, 1):
        entry = entries[names[0]]
        with Image.open(SHOTS / entry['viewportFilename']) as screenshot:
            portrait = entry['viewport']['width'] <= 430 or (
                entry.get('captureType') == 'component' and screenshot.height > 1.1 * screenshot.width
            )
        width, height = (595, 842) if portrait else (PAGE_W, PAGE_H)
        page = doc.new_page(width=width, height=height)
        page.insert_font(fontname='Review', fontfile=str(FONT))
        page.insert_font(fontname='ReviewBold', fontfile=str(FONT_BOLD))
        page.draw_rect(fitz.Rect(0, 0, width, 59), fill=NAVY, width=0)
        text(page, 'NFTICKET V6.3.1 · NGHIỆM THU V4 CỤC BỘ', fitz.Rect(28, 10, width - 28, 25), 8, (0.79, 0.81, 0.93), True)
        for before, after in [('Visitor', 'Khách'), ('Buyer', 'Người mua'), ('Admin', 'Quản trị'), ('Organizer', 'Nhà tổ chức'), ('receipt', 'xác nhận'), ('Claim hoàn tiền', 'Nhận khoản hoàn')]:
            title = title.replace(before, after)
        text(page, title, fitz.Rect(28, 29, width - 28, 53), 16, (1, 1, 1), True)
        add_image(page, entry, fitz.Rect(22, 67, width - 22, height - 31))
        text(page, 'Hardhat Local · Chain 31337 · ETH giả lập', fitz.Rect(28, height - 22, width - 85, height - 5), 8)
        text(page, f'{page_no:02d} / {len(PAGES)}', fitz.Rect(width - 72, height - 22, width - 25, height - 5), 8, MUTED, True)
    doc.set_metadata({"title": "NFTicket V6.3.1 — UI/UX Final Review", "author": "NFTicket project review", "subject": "Actor-based V4 local browser evidence; Hardhat chain 31337"})
    doc.save(OUTPUT, garbage=4, deflate=True)
    doc.close()
    print(f"PASS wrote {OUTPUT.name} ({len(PAGES)} pages) from {len(entries)} manifest entries")


if __name__ == "__main__":
    main()
