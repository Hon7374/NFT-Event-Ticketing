import os
from pathlib import Path

import fitz
from PIL import Image, ImageDraw


root = Path(__file__).resolve().parents[1]
evidence = root / "docs/evidence/v6.3.1-polish"
pdf_path = Path(os.environ.get("NFTICKET_REVIEW_PDF", evidence / "NFTicket-UI-UX-FINAL-REVIEW-V6.3.1.pdf"))
contact_path = Path(os.environ.get(
    "NFTICKET_REVIEW_CONTACT_SHEET", evidence / "pdf-review-contact-sheet.png"
))
document = fitz.open(pdf_path)
if len(document) == 0:
    raise AssertionError("The review PDF has no pages")

thumbs = []
failures = []
seen = {}
for page_number, page in enumerate(document, 1):
    contents = page.get_text().replace("\u00a0", " ")
    images = page.get_image_info(hashes=True)
    if (f"{page_number:02d} / {len(document)}" not in contents
            or "NGHIỆM THU V4 CỤC BỘ" not in contents or len(images) != 1
            or "Kỳ vọng:" not in contents or "Quan sát:" not in contents):
        failures.append(page_number)
    for image in images:
        digest = image["digest"]
        if digest in seen:
            raise AssertionError(f"Duplicate embedded evidence on pages {seen[digest]} and {page_number}")
        seen[digest] = page_number
    pixmap = page.get_pixmap(matrix=fitz.Matrix(0.5, 0.5), alpha=False)
    image = Image.frombytes("RGB", (pixmap.width, pixmap.height), pixmap.samples)
    image.thumbnail((410, 290))
    tile = Image.new("RGB", (430, 320), "white")
    tile.paste(image, ((430 - image.width) // 2, 5))
    ImageDraw.Draw(tile).text((10, 298), f"Page {page_number:02d}", fill="#344054")
    thumbs.append(tile)

if failures:
    raise AssertionError(f"PDF pages missing labels or screenshot images: {failures}")

sheet = Image.new("RGB", (430 * 4, 320 * ((len(thumbs) + 3) // 4)), "#e5e7eb")
for index, tile in enumerate(thumbs):
    sheet.paste(tile, ((index % 4) * 430, (index // 4) * 320))
contact_path.parent.mkdir(parents=True, exist_ok=True)
sheet.save(contact_path)
print(f"PASS rendered and inspected {len(document)} pages: {contact_path.name}")
