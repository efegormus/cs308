"""Check repository links without fetching external sites or starting a server."""
import re
import unittest
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]


def markdown(path):
    return re.sub(r"^```.*?^```[^\n]*", "", path.read_text(encoding="utf-8"), flags=re.M | re.S)


def headings(text):
    for heading in re.findall(r"^#+ (.+)$", text, re.M):
        yield re.sub(r"[^\w -]", "", heading.strip().lower()).replace(" ", "-")


class DocumentationTests(unittest.TestCase):
    def test_local_links_and_section_references(self):
        pages = {p: markdown(p) for pattern in ("*.md", "docs/**/*.md", "frontend/*.md", "scripts/*.md", ".github/*.md")
                 for p in ROOT.glob(pattern)}
        sections = {path: set(headings(text)) for path, text in pages.items()}
        for page, text in pages.items():
            for href in re.findall(r"\]\(([^ )\n]+)", text):
                link = urlsplit(href)
                if link.scheme or link.netloc:
                    continue
                with self.subTest(page=str(page.relative_to(ROOT)), link=href):
                    target = (page.parent / unquote(link.path)).resolve() if link.path else page
                    self.assertTrue(target.exists(), f"Missing target {target}")
                    if link.fragment and target in sections:
                        self.assertIn(unquote(link.fragment), sections[target])
