from __future__ import annotations

import json
from pathlib import Path

import fitz
from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / "docs/evidence/v6.3.1-reconciliation"
SHOTS = EVIDENCE / "screenshots-v4"
MANIFEST = SHOTS / "screenshot-manifest.json"
OUTPUT = ROOT / "NFTicket-UI-UX-FINAL-REVIEW-V6.3.1.pdf"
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
    ("Buyer · Hủy sự kiện và hoàn tiền đầy đủ", ["v4-buyer-cancel-refund", "v4-buyer-full-refund"]),
    ("Dispute · Gửi khiếu nại, hồ sơ, bằng chứng và đề xuất", ["v4-buyer-dispute", "v4-arbitrator-case-list", "v4-arbitrator-evidence-review", "v4-arbitrator-resolution-proposal"]),
    ("Buyer · Claim hoàn tiền một phần", ["v4-buyer-partial-refund"]),
    ("Admin · Tổng quan hệ thống", ["v4-admin-dashboard"]),
    ("Admin · Cấp và thu hồi quyền Organizer", ["v4-admin-organizer-management", "v4-admin-grant", "v4-admin-revoke"]),
    ("Admin · Quản lý sự kiện", ["v4-admin-events"]),
    ("Admin · Lịch sử giao dịch", ["v4-admin-transactions"]),
    ("Organizer #3 · Dashboard độc lập", ["v4-organizer-dashboard"]),
    ("Organizer #3 · Tạo sự kiện", ["v4-organizer-create-event"]),
    ("Organizer #3 - Event management and V4 finance", ["v4-organizer-event-management", "v4-organizer-settlement"]),
    ("Staff #2 - Mobile scanner", ["v4-staff-scanner-mobile"]),
    ("Staff #2 · Kiểm soát vé và check-in", ["v4-staff-scanner", "v4-staff-checkin-pending", "v4-staff-checkin", "v4-staff-duplicate-rejected"]),
    ("Arbitrator · Một signer, Safe quorum 2/3 và kết quả", ["v4-arbitrator-single-approval", "v4-arbitrator-resolution"]),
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


def add_image(page: fitz.Page, name: str, entry: dict, cell: fitz.Rect, single: bool) -> None:
    card = fitz.Rect(cell)
    page.draw_rect(card, color=LINE, fill=(1, 1, 1), width=0.7)
    pad = 10
    title_h = 65 if not single else 0
    footer_h = 44 if not single else 0
    if single:
        deployment = entry.get("deploymentScope", {})
        meta = [
            f"Actor: {clean(entry.get('actor'))}    Wallet: {clean(entry.get('wallet'))}",
            f"Route: {clean(entry.get('route'))}    Viewport: {clean(entry.get('viewport'))}",
            f"Contract: V{entry.get('contractVersion', '—')} · {clean(deployment.get('name'), 'Hardhat Local')} chain {clean(deployment.get('chainId'), '31337')}",
            f"Address: {clean(deployment.get('address'))}    Safe: {clean(deployment.get('court'))}    Instance: {clean(deployment.get('instanceId'))}",
            f"Expected: {clean(entry.get('expectedState'))}",
            f"Observed page state: {clean(entry.get('actualState'))}",
        ]
        meta_rect = fitz.Rect(card.x0 + pad, card.y1 - 94, card.x1 - pad, card.y1 - pad)
        page.draw_rect(meta_rect, color=PALE, fill=PALE, width=0)
        for index, line in enumerate(meta):
            text(page, line, fitz.Rect(meta_rect.x0 + 7, meta_rect.y0 + 4 + index * 13, meta_rect.x1 - 7, meta_rect.y0 + 17 + index * 13), 6.7, INK if index < 4 else MUTED, index == 0)
        image_box = fitz.Rect(card.x0 + pad, card.y0 + pad, card.x1 - pad, meta_rect.y0 - 8)
    else:
        deployment = entry.get("deploymentScope", {})
        address = clean(entry.get("wallet"))
        if len(address) > 18:
            address = f"{address[:10]}…{address[-6:]}"
        lines = [
            f"{clean(entry.get('actor'))} · {address}",
            f"{clean(entry.get('route'))} · {clean(entry.get('viewport'))} · V{entry.get('contractVersion', '—')} / {clean(deployment.get('instanceId'))}",
            f"Expected: {clean(entry.get('expectedState'))}",
            f"Observed: {clean(entry.get('actualState'))}",
        ]
        for index, line in enumerate(lines):
            text(page, line, fitz.Rect(card.x0 + pad, card.y0 + pad + index * 12, card.x1 - pad, card.y0 + pad + (index + 1) * 12), 6.1 if index > 1 else 6.5, INK if index < 2 else MUTED, index == 0)
        image_box = fitz.Rect(card.x0 + pad, card.y0 + title_h, card.x1 - pad, card.y1 - footer_h)
        note = clean(entry.get("expectedState"))
        actual = clean(entry.get("actualState"))
        text(page, f"Expected: {note}\nObserved: {actual}", fitz.Rect(card.x0 + pad, card.y1 - footer_h + 3, card.x1 - pad, card.y1 - pad), 6.5, MUTED)

    image_path = SHOTS / str(entry.get("viewportFilename") or f"{name}.png")
    if not image_path.is_file():
        raise FileNotFoundError(f"Required V4 evidence image is missing: {image_path}")
    page.draw_rect(image_box, color=LINE, fill=(1, 1, 1), width=0.5)
    page.insert_image(fitted_rect(image_path, image_box), filename=str(image_path), keep_proportion=True, overlay=True)


def main() -> None:
    if not FONT.is_file() or not FONT_BOLD.is_file():
        raise FileNotFoundError("Arial font files are required to render Vietnamese metadata.")
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    entries = {Path(row["filename"]).stem: row for row in manifest if row.get("filename")}
    missing = sorted({name for _, names in PAGES for name in names if name not in entries})
    if missing:
        raise ValueError("Manifest is missing screenshot metadata for: " + ", ".join(missing))

    doc = fitz.open()
    for page_no, (title, names) in enumerate(PAGES, 1):
        page = doc.new_page(width=PAGE_W, height=PAGE_H)
        page.insert_font(fontname="Review", fontfile=str(FONT))
        page.insert_font(fontname="ReviewBold", fontfile=str(FONT_BOLD))
        page.draw_rect(fitz.Rect(0, 0, PAGE_W, 68), color=NAVY, fill=NAVY, width=0)
        page.draw_rect(fitz.Rect(0, 66, PAGE_W, 69), color=PURPLE, fill=PURPLE, width=0)
        text(page, "NFTICKET V6.3.1  /  V4 LOCAL REVIEW", fitz.Rect(36, 13, 806, 30), 8, (0.79, 0.81, 0.93), True)
        text(page, title, fitz.Rect(36, 34, 806, 60), 15, (1, 1, 1), True)
        text(page, f"{page_no:02d} / 22", fitz.Rect(770, 570, 806, 584), 8, MUTED, True)
        page.draw_line(fitz.Point(36, 560), fitz.Point(806, 560), color=LINE, width=0.7)
        text(page, "Hardhat Local · chain 31337 · ETH giả lập · ảnh lấy từ lượt browser V4 có manifest", fitz.Rect(36, 570, 700, 584), 7, MUTED)

        if len(names) == 1:
            cell = fitz.Rect(36, 82, 806, 552)
            add_image(page, names[0], entries[names[0]], cell, single=True)
        elif len(names) == 2:
            cells = [fitz.Rect(36, 90, 418, 548), fitz.Rect(424, 90, 806, 548)]
            for name, cell in zip(names, cells):
                add_image(page, name, entries[name], cell, single=False)
        elif len(names) == 3:
            cells = [fitz.Rect(36, 88, 418, 320), fitz.Rect(424, 88, 806, 320), fitz.Rect(230, 326, 612, 552)]
            for name, cell in zip(names, cells):
                add_image(page, name, entries[name], cell, single=False)
        elif len(names) == 4:
            cells = [fitz.Rect(36, 88, 418, 320), fitz.Rect(424, 88, 806, 320), fitz.Rect(36, 326, 418, 552), fitz.Rect(424, 326, 806, 552)]
            for name, cell in zip(names, cells):
                add_image(page, name, entries[name], cell, single=False)
        else:
            raise ValueError(f"Unsupported evidence panel count on page {page_no}: {len(names)}")

    if len(doc) != 22:
        raise AssertionError(f"Expected exactly 22 PDF pages, got {len(doc)}")
    doc.set_metadata({"title": "NFTicket V6.3.1 — UI/UX Final Review", "author": "NFTicket project review", "subject": "Actor-based V4 local browser evidence; Hardhat chain 31337"})
    doc.save(OUTPUT, garbage=4, deflate=True)
    doc.close()
    print(f"PASS wrote {OUTPUT.name} ({len(PAGES)} pages) from {len(entries)} manifest entries")


if __name__ == "__main__":
    main()
