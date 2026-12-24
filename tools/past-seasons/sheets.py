"""Reads .xlsx files with the standard library only: values as saved, dates turned back into what was typed."""
import re
import zipfile
from datetime import date, timedelta
from xml.etree import ElementTree as ET

M = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"


def record(value):
    """A record or level the spreadsheet took for a date: 43953 (2 May 2020) was typed as 5-2."""
    day = date(1899, 12, 30) + timedelta(days=int(value))
    return f"{day.month}-{day.day}"


def _column(ref):
    n = 0
    for letter in re.match(r"[A-Z]+", ref)[0]:
        n = n * 26 + ord(letter) - 64
    return n


def _dates(book):
    """The style numbers that show a date."""
    styles = ET.fromstring(book.read("xl/styles.xml"))
    own = {int(f.get("numFmtId")): f.get("formatCode") for f in styles.iter(M + "numFmt")}
    out = set()
    for i, xf in enumerate(styles.find(M + "cellXfs")):
        n = int(xf.get("numFmtId", 0))
        code = re.sub(r'"[^"]*"|\[[^\]]*\]|\\.', "", own.get(n, ""))
        if 14 <= n <= 17 or n == 22 or re.search(r"[dy]", code, re.I) or re.fullmatch(r"m+\W+d*", code, re.I):
            out.add(i)
    return out


class Day(str):
    """A date cell as month-day, with the number behind it."""
    serial = 0


def read(path):
    """{sheet name: {(row, column): value}}, rows and columns from 1."""
    book = zipfile.ZipFile(path)
    names = set(book.namelist())
    shared = []
    if "xl/sharedStrings.xml" in names:
        for si in ET.fromstring(book.read("xl/sharedStrings.xml")):
            shared.append("".join(t.text or "" for t in si.iter(M + "t")))
    dates = _dates(book)
    links = {r.get("Id"): r.get("Target") for r in ET.fromstring(book.read("xl/_rels/workbook.xml.rels"))}
    out = {}
    for sheet in ET.fromstring(book.read("xl/workbook.xml")).iter(M + "sheet"):
        target = links[sheet.get(R + "id")].lstrip("/")
        cells = {}
        for c in ET.fromstring(book.read(target if target.startswith("xl/") else "xl/" + target)).iter(M + "c"):
            v = c.find(M + "v")
            kind = c.get("t")
            if kind == "inlineStr":
                value = "".join(t.text or "" for t in c.iter(M + "t"))
            elif v is None or v.text is None:
                continue
            elif kind == "s":
                value = shared[int(v.text)]
            elif kind in ("str", "e"):
                value = v.text
            else:
                value = float(v.text)
                if int(c.get("s", 0)) in dates and value > 40000:
                    day = Day(record(value))
                    day.serial = int(value)
                    value = day
                elif value == int(value):
                    value = int(value)
            if value == "":
                continue
            ref = c.get("r")
            cells[int(re.search(r"\d+", ref)[0]), _column(ref)] = value
        out[sheet.get("name")] = cells
    return out


def letter(n):
    s = ""
    while n:
        n, r = divmod(n - 1, 26)
        s = chr(65 + r) + s
    return s


if __name__ == "__main__":
    import sys
    sys.stdout.reconfigure(encoding="utf-8")
    for name, cells in read(sys.argv[1]).items():
        print("=====", name)
        rows = {}
        for (r, c), v in sorted(cells.items()):
            rows.setdefault(r, []).append(f"{letter(c)}={v}{'*' if isinstance(v, Day) else ''}")
        for r, v in rows.items():
            print(r, " | ".join(v))
