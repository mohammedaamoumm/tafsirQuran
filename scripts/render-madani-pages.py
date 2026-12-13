import argparse
import hashlib
import re
import zipfile
from pathlib import Path

import pymupdf


EXPECTED_SHA256 = "280c5d71ca16aaeeb3a343be1b92c76fa6df71d0671e202c026fde12402d9eef"
EXPECTED_PAGES = 604
PAGE_SCALE = 2.22
PAGE_PATTERN = re.compile(r"(^|/)(\d{3})___Hafs39__DM\.ai$")


def sha256_file(path):
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def render_pages(archive_path, output_dir):
    actual_hash = sha256_file(archive_path)
    if actual_hash != EXPECTED_SHA256:
        raise ValueError(f"Unexpected archive SHA-256: {actual_hash}")

    with zipfile.ZipFile(archive_path) as archive:
        pages = []
        for member in archive.namelist():
            match = PAGE_PATTERN.search(member.replace("\\", "/"))
            if match:
                pages.append((int(match.group(2)), member))

        pages.sort()
        expected_numbers = list(range(1, EXPECTED_PAGES + 1))
        if [number for number, _ in pages] != expected_numbers:
            raise ValueError(f"Expected {EXPECTED_PAGES} sequential page files; found {len(pages)}")

        output_dir.mkdir(parents=True, exist_ok=True)
        for number, member in pages:
            payload = archive.read(member)
            if not payload.startswith(b"%PDF-"):
                raise ValueError(f"Page {number} is not a PDF-compatible Illustrator file")

            document = pymupdf.open(stream=payload, filetype="pdf")
            if document.page_count != 1:
                raise ValueError(f"Page {number} contains {document.page_count} PDF pages")
            pixmap = document[0].get_pixmap(
                matrix=pymupdf.Matrix(PAGE_SCALE, PAGE_SCALE),
                alpha=False,
            )
            pixmap.save(output_dir / f"{number:03}.png")
            document.close()
            if number % 25 == 0 or number == EXPECTED_PAGES:
                print(f"Rendered {number}/{EXPECTED_PAGES} pages")


def main():
    parser = argparse.ArgumentParser(description="Render the official 1441H Madinah Mushaf pages.")
    parser.add_argument("archive", type=Path, help="Verified official Illustrator archive")
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("public/pages-madani"),
        help="Output directory for PNG page images",
    )
    args = parser.parse_args()
    render_pages(args.archive, args.output)


if __name__ == "__main__":
    main()
