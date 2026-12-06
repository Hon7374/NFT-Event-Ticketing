from pathlib import Path

import fitz
from PIL import Image, ImageDraw


root = Path(__file__).resolve().parents[1]
pdf_path = root / "NFTicket-UI-UX-FINAL-REVIEW-V6.3.1.pdf"
contact_path = root / "docs/evidence/v6.3.1-reconciliation/pdf-review-contact-sheet.png"
document = fitz.open(pdf_path)
if len(document) != 22:
    raise AssertionError(f"Expected 22 pages, got {len(document)}")

thumbs = []
failures = []
for page_number, page in enumerate(document, 1):
    contents = page.get_text().replace("\u00a0", " ")
    if f"{page_number:02d} / 22" not in contents or "V4 LOCAL REVIEW" not in contents or not page.get_images():
        failures.append(page_number)
    pixmap = page.get_pixmap(matrix=fitz.Matrix(0.5, 0.5), alpha=False)
    image = Image.frombytes("RGB", (pixmap.width, pixmap.height), pixmap.samples)
    image.thumbnail((410, 290))
    tile = Image.new("RGB", (430, 320), "white")
    tile.paste(image, ((430 - image.width) // 2, 5))
    ImageDraw.Draw(tile).text((10, 298), f"Page {page_number:02d}", fill="#344054")
    thumbs.append(tile)

if failures:
    raise AssertionError(f"PDF pages missing labels or screenshot images: {failures}")

sheet = Image.new("RGB", (430 * 4, 320 * 6), "#e5e7eb")
for index, tile in enumerate(thumbs):
    sheet.paste(tile, ((index % 4) * 430, (index // 4) * 320))
contact_path.parent.mkdir(parents=True, exist_ok=True)
sheet.save(contact_path)
print(f"PASS rendered and inspected {len(document)} pages: {contact_path}")
