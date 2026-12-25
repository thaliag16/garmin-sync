"""Put the dashboard page together for both the Claude artifact and the website.

templates/dashboard.html holds the styles, shared cards and chart helpers.
templates/layout.html arranges them into the overview and each dashboard.
templates/analytics.js draws the overview and the extra charts.
"""
import pathlib
import re

T = pathlib.Path(__file__).resolve().parent.parent / "templates"


def assemble():
    """Return (style block, page body, scripts), with {{PLACEHOLDER}} values still to fill."""
    head, body = (T / "dashboard.html").read_text().split("</style>", 1)
    cards = {m[2]: m[0] for m in re.finditer(r'<(section|header) id="([\w-]+)".*?</\1>', body, re.S)}
    scripts = body[body.index("<script>"):] + "\n<script>\n" + (T / "analytics.js").read_text() + "</script>\n"
    page = re.sub(r"\{\{section:([\w-]+)\}\}", lambda m: cards[m[1]], (T / "layout.html").read_text())
    ids = re.findall(r'\bid="([^"]+)"', page)
    twice = sorted({i for i in ids if ids.count(i) > 1})
    if twice:
        raise SystemExit(f"layout: id used twice: {', '.join(twice)}")
    return head + "</style>\n", page, scripts
