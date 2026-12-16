"""One-off/dev script: turns the two sheets of the original workbook into JSON
templates (column widths, row heights, merges, borders, fills, fonts, static text)
so the web app can redraw the forms with the exact same grid. Usage:
  python3 -I scripts/extract_template.py <path/to/DKL_DAN_ST.xlsx> src/lib/pdf/templates
Input cells (sample data) are blanked, the app fills them at runtime."""
import sys, json, re, warnings
warnings.filterwarnings("ignore")
import openpyxl
from openpyxl.utils import get_column_letter, range_boundaries

src, outdir = sys.argv[1], sys.argv[2]
wb = openpyxl.load_workbook(src)

def col_widths(ws, maxcol):
    w = {}
    for key, d in ws.column_dimensions.items():
        for c in range(d.min or 1, min(d.max or d.min, maxcol) + 1):
            w[c] = (d.width, bool(d.hidden))
    out, hid = [], []
    for c in range(1, maxcol + 1):
        width, hidden = w.get(c, (ws.sheet_format.defaultColWidth or 9.14, False))
        # Excel width (chars) -> points (96dpi px * 0.75)
        out.append(0 if hidden else round((int(width * 7 + 5)) * 0.75, 2))
    return out

def color(c):
    if c is None: return None
    try:
        if c.type == "rgb" and isinstance(c.rgb, str):
            return "#" + c.rgb[-6:]
        if c.type == "theme":
            base = {0: 255, 1: 0}.get(c.theme)
            if base is None: return "#808080"
            t = c.tint or 0
            v = base * (1 + t) if t < 0 else base + (255 - base) * t
            v = max(0, min(255, int(round(v))))
            return "#%02x%02x%02x" % (v, v, v)
        if c.type == "indexed":
            return "#000000" if c.indexed in (8, 64) else "#808080"
    except Exception:
        pass
    return None

def side(s):
    if s is None or not s.style: return None
    return [s.style, color(s.color) or "#000000"]

def extract(name, maxrow, maxcol, blank, key):
    ws = wb[name]
    merges = [list(range_boundaries(str(m))) for m in ws.merged_cells.ranges]  # minc,minr,maxc,maxr
    cols = col_widths(ws, maxcol)
    rows = []
    for r in range(1, maxrow + 1):
        h = ws.row_dimensions[r].height if r in ws.row_dimensions else None
        rows.append(h or ws.sheet_format.defaultRowHeight or 12.75)
    cells = {}
    for r in range(1, maxrow + 1):
        for c in range(1, maxcol + 1):
            cell = ws.cell(r, c)
            addr = f"{get_column_letter(c)}{r}"
            d = {}
            v = cell.value
            if v is not None and addr not in blank and isinstance(v, str) and not v.startswith("="):
                if v.strip(): d["v"] = v
            b = cell.border
            bs = {k: side(getattr(b, k)) for k in ("left", "right", "top", "bottom")}
            bs = {k[0]: v for k, v in bs.items() if v}
            if bs: d["b"] = bs
            if cell.fill and cell.fill.fill_type == "solid":
                f = color(cell.fill.fgColor)
                if f and f.lower() != "#ffffff": d["fill"] = f
            if d:
                f = cell.font
                d["f"] = [f.name, f.sz, int(bool(f.b)), int(bool(f.i)), int(bool(f.u))]
                a = cell.alignment
                d["a"] = [a.horizontal, a.vertical, int(bool(a.wrap_text)), a.indent or 0]
                cells[addr] = d
    return {"key": key, "cols": cols, "rows": rows, "merges": merges, "cells": cells}

st_blank = set("B8 C8 E8 F8 G8 H8 B10 D10 I10 B12 E12 H12 J12 D23 D26 D27 D28 I26 B14 D13".split())
st = extract("Form ST", 31, 11, st_blank, "st")
dk_blank = set("E4 E5 P4 P5 P6 D9 K9 D10 K10 D11 K11 B13 AN10 X26 AB32 AB33 AB35 AA36 AA41".split())
for r in range(17, 26):
    for c in ("C", "F", "I", "P", "T", "B"):
        dk_blank.add(f"{c}{r}")
dk = extract("Form Deklarasi (2)", 50, 32, dk_blank, "deklarasi")
for t, f in ((st, "st.json"), (dk, "deklarasi.json")):
    json.dump(t, open(f"{outdir}/{f}", "w"), separators=(",", ":"))
    print(f, len(json.dumps(t)), "bytes", len(t["cells"]), "cells")
