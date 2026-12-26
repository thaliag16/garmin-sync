"""Put the dashboard page together for both the Claude artifact and the website.

templates/dashboard.html holds the styles, shared cards and chart helpers.
templates/layout.html arranges them into the overview and each dashboard.
templates/analytics.js draws the overview and the extra charts.
"""
import pathlib
import re
import sys

T = pathlib.Path(__file__).resolve().parent.parent / "templates"


def check_weeks(weeks):
    """Stop on plans written before the switch to miles, rather than drawing a broken page."""
    for i, w in enumerate(weeks, 1):
        if "mi_target" not in w:
            old = f" (it has km_target {w['km_target']})" if "km_target" in w else ""
            sys.exit(f"plan week {i} has no mi_target{old}. Plans are in miles: "
                     "divide km by 1.609 and name the field mi_target.")
    return weeks


def assemble():
    """Return (style block, page body, scripts), with {{PLACEHOLDER}} values still to fill."""
    head, body = (T / "dashboard.html").read_text().split("</style>", 1)
    cards = {m[2]: m[0] for m in re.finditer(r'<(section|header) id="([\w-]+)".*?</\1>', body, re.S)}
    scripts = body[body.index("<script>"):] + "\n<script>\n" + (T / "analytics.js").read_text() + "</script>\n"
    page = re.sub(r"\{\{section:([\w-]+)\}\}", lambda m: cards[m[1]], (T / "layout.html").read_text())
    # A card shown again on the overview needs an id of its own.
    page = re.sub(r"\{\{copy:([\w-]+)\}\}", lambda m: cards[m[1]].replace(f'id="{m[1]}"', f'id="o-{m[1]}"', 1), page)
    page = re.sub(r"\{\{lede:([\w-]+)\}\}", lambda m: re.search(r'<p class="v-lede">.*?</p>', cards[m[1]], re.S)[0], page)
    ids = re.findall(r'\bid="([^"]+)"', page)
    twice = sorted({i for i in ids if ids.count(i) > 1})
    if twice:
        raise SystemExit(f"layout: id used twice: {', '.join(twice)}")
    return head + "</style>\n", page, scripts
