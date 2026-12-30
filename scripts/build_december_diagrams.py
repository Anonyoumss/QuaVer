#!/usr/bin/env python3
"""Generate clean SVG diagrams for Module 9 "December Most Repeated" (mod-q9)."""
import math
import os

OUT = os.path.join(os.path.dirname(__file__), "..", "public", "december-images")
os.makedirs(OUT, exist_ok=True)

INK = "#0d3b44"
LINE = "#0f5e6b"
SHADE = "#f3a683"
SHADE2 = "#7fd1c7"
SHADE3 = "#8fb8f0"
PAPER = "#ffffff"
GRID = "#d7e3e5"


def wrap(body, w=520, h=340):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">'
        f'<defs><style>'
        f'text{{font-family:"DejaVu Sans",Arial,sans-serif;fill:{INK};font-size:15px}}'
        f'.lbl{{font-size:14px;fill:{INK}}}'
        f'.small{{font-size:11px;fill:#4b6a70}}'
        f'.bold{{font-weight:700;fill:#ffffff}}'
        f'</style></defs>'
        f'<rect width="{w}" height="{h}" fill="{PAPER}"/>{body}</svg>'
    )


def save(name, body, w=520, h=340):
    open(os.path.join(OUT, name), "w").write(wrap(body, w, h))


def pt(cx, cy, r, deg):
    a = math.radians(deg)
    return cx + r * math.cos(a), cy + r * math.sin(a)


def pie_sector(cx, cy, r, a0, a1, fill, label=None):
    x0, y0 = pt(cx, cy, r, a0)
    x1, y1 = pt(cx, cy, r, a1)
    large = 1 if (a1 - a0) % 360 > 180 else 0
    d = f"M{cx},{cy} L{x0:.2f},{y0:.2f} A{r},{r} 0 {large} 1 {x1:.2f},{y1:.2f} Z"
    out = f'<path d="{d}" fill="{fill}" stroke="#ffffff" stroke-width="2"/>'
    if label:
        mx, my = pt(cx, cy, r * 0.62, (a0 + a1) / 2)
        out += f'<text x="{mx:.1f}" y="{my:.1f}" text-anchor="middle" dominant-baseline="middle" class="lbl" style="fill:#0d3b44;font-weight:700">{label}</text>'
    return out


def population():
    groups = ["<1", "2–4", "5–9", "10–14", "15–19", "20–24", "25–29", "30–34",
              "35–39", "40–44", "45–49", "50–54", "55–59", "60–65", "66–69"]
    men = [.25, 1.04, 1.22, 1.00, .89, .69, .49, .43, .41, .31, .26, .21, .20, .23, .33]
    women = [.20, .97, 1.17, .99, .78, .75, .55, .44, .40, .30, .22, .20, .21, .19, .25]
    w, h = 720, 400
    x0, y0, pw, ph = 60, 60, 640, 270
    top = 1.3
    b = f'<line x1="{x0}" y1="{y0+ph}" x2="{x0+pw}" y2="{y0+ph}" stroke="{INK}" stroke-width="2"/>'
    b += f'<line x1="{x0}" y1="{y0}" x2="{x0}" y2="{y0+ph}" stroke="{INK}" stroke-width="2"/>'
    for v in [0, 0.4, 0.8, 1.2]:
        y = y0 + ph - ph * v / top
        b += f'<line x1="{x0}" y1="{y:.1f}" x2="{x0+pw}" y2="{y:.1f}" stroke="{GRID}" stroke-width="1"/>'
        b += f'<text x="{x0-8}" y="{y+4:.1f}" text-anchor="end" class="small">{v:g}</text>'
    gw = pw / len(groups)
    for i, g in enumerate(groups):
        gx = x0 + i * gw
        for j, (val, col) in enumerate([(men[i], LINE), (women[i], SHADE)]):
            bh = ph * val / top
            bx = gx + gw * (0.18 + j * 0.34)
            b += f'<rect x="{bx:.1f}" y="{y0+ph-bh:.1f}" width="{gw*0.28:.1f}" height="{bh:.1f}" fill="{col}"/>'
        b += f'<text x="{gx+gw/2:.1f}" y="{y0+ph+16}" text-anchor="middle" class="small">{g}</text>'
    b += f'<rect x="{x0}" y="14" width="14" height="14" fill="{LINE}"/><text x="{x0+20}" y="26" class="lbl" style="fill:#0d3b44">Men</text>'
    b += f'<rect x="{x0+80}" y="14" width="14" height="14" fill="{SHADE}"/><text x="{x0+100}" y="26" class="lbl" style="fill:#0d3b44">Women</text>'
    b += f'<text x="{x0+pw}" y="26" text-anchor="end" class="small">Population (millions) by age group</text>'
    b += f'<text x="{w/2}" y="{h-14}" text-anchor="middle" class="small">Age group (years)</text>'
    save("population-bars.svg", b, w, h)


def pie_quarter():
    w, h = 480, 310
    cx, cy, r = 150, 160, 110
    a = -90.0
    b = ""
    for pct, col, lab in [(16, SHADE3, "16%"), (40, LINE, "144°"), (20, SHADE, "20%"), (24, SHADE2, "?")]:
        sweep = pct * 3.6
        b += pie_sector(cx, cy, r, a, a + sweep, col, lab)
        a += sweep
    b += f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="none" stroke="{INK}" stroke-width="2"/>'
    b += f'<text x="300" y="130" class="lbl" style="fill:#0d3b44;font-weight:700">Pie chart</text>'
    b += f'<text x="300" y="156" class="small">144° = 40%</text>'
    b += f'<text x="300" y="176" class="small">One sector is hidden (?)</text>'
    save("pie-quarter.svg", b, w, h)


def clothes():
    months = ["January", "February", "March", "May", "June"]
    men = [55, 45, 40, 70, 55]
    women = [60, 50, 35, 60, 75]
    children = [35, 25, 40, 55, 50]
    totals = [150, 120, 115, 185, 180]
    w, h = 680, 380
    x0, y0, pw, ph = 50, 70, 610, 240
    top = 200
    b = f'<line x1="{x0}" y1="{y0+ph}" x2="{x0+pw}" y2="{y0+ph}" stroke="{INK}" stroke-width="2"/>'
    b += f'<line x1="{x0}" y1="{y0}" x2="{x0}" y2="{y0+ph}" stroke="{INK}" stroke-width="2"/>'
    for v in [0, 50, 100, 150, 200]:
        y = y0 + ph - ph * v / top
        b += f'<line x1="{x0}" y1="{y:.1f}" x2="{x0+pw}" y2="{y:.1f}" stroke="{GRID}" stroke-width="1"/>'
        b += f'<text x="{x0-8}" y="{y+4:.1f}" text-anchor="end" class="small">{v}</text>'
    gw = pw / len(months)
    for i, m in enumerate(months):
        gx = x0 + i * gw
        for j, (arr, col) in enumerate([(men, LINE), (women, SHADE), (children, "#f2d16b")]):
            bh = ph * arr[i] / top
            bx = gx + gw * (0.14 + j * 0.25)
            b += f'<rect x="{bx:.1f}" y="{y0+ph-bh:.1f}" width="{gw*0.21:.1f}" height="{bh:.1f}" fill="{col}"/>'
        b += f'<text x="{gx+gw/2:.1f}" y="{y0+ph+18}" text-anchor="middle" class="lbl" style="fill:#0d3b44">{m}</text>'
        b += f'<text x="{gx+gw/2:.1f}" y="{y0+ph+38}" text-anchor="middle" class="lbl" style="fill:#0d3b44;font-weight:700">Total {totals[i]}</text>'
    lx = x0
    for col, name in [(LINE, "Men"), (SHADE, "Women"), ("#f2d16b", "Children")]:
        b += f'<rect x="{lx}" y="16" width="14" height="14" fill="{col}"/><text x="{lx+20}" y="28" class="lbl" style="fill:#0d3b44">{name}</text>'
        lx += 110
    b += f'<text x="{x0+pw}" y="28" text-anchor="end" class="small">Sales (thousands) — totals printed above each month</text>'
    save("clothes-sales.svg", b, w, h)


def results_line():
    w, h = 600, 360
    x0, y0, pw, ph = 70, 50, 430, 240
    b = f'<line x1="{x0}" y1="{y0+ph}" x2="{x0+pw+20}" y2="{y0+ph}" stroke="{INK}" stroke-width="2"/>'
    b += f'<line x1="{x0}" y1="{y0+ph}" x2="{x0}" y2="{y0-20}" stroke="{INK}" stroke-width="2"/>'
    xs = [x0 + 30, x0 + 130, x0 + 250, x0 + 370]
    series = [("Ahmed", LINE, [0.40, 0.55, 0.72, 0.91]),
              ("Mohammed", SHADE, [0.18, 0.34, 0.52, 0.70]),
              ("Khalid", SHADE3, [0.08, 0.18, 0.28, 0.40])]
    for name, col, ys in series:
        pts = [(x, y0 + ph - ph * v) for x, v in zip(xs, ys)]
        s = " ".join(f"{x:.1f},{y:.1f}" for x, y in pts)
        b += f'<polyline points="{s}" fill="none" stroke="{col}" stroke-width="4" stroke-linecap="round"/>'
        for x, y in pts:
            b += f'<circle cx="{x:.1f}" cy="{y:.1f}" r="3" fill="{col}" stroke="{INK}" stroke-width="1.5"/>'
        b += f'<text x="{pts[-1][0]+12:.1f}" y="{pts[-1][1]+5:.1f}" class="lbl" style="fill:#0d3b44;font-weight:700">{name}</text>'
    for x, yr in zip(xs, ["1443", "1444", "1445", "1446"]):
        b += f'<text x="{x:.1f}" y="{y0+ph+22}" text-anchor="middle" class="lbl" style="fill:#0d3b44;font-weight:700">{yr}</text>'
    b += f'<text x="{w/2}" y="{h-16}" text-anchor="middle" class="small">Results by year (higher is better)</text>'
    save("yearly-results-line.svg", b, w, h)


def triangle_x():
    w, h = 460, 320
    A = (230, 50)
    B = (70, 250)
    C = (390, 250)
    b = f'<polygon points="{A[0]},{A[1]} {B[0]},{B[1]} {C[0]},{C[1]}" fill="#f4fafb" stroke="{INK}" stroke-width="3"/>'
    b += f'<path d="M199,96 A44,44 0 0 0 261,96" fill="none" stroke="{LINE}" stroke-width="2"/>'
    b += f'<text x="230" y="118" text-anchor="middle" class="lbl" style="fill:#0d3b44;font-weight:700">50°</text>'
    b += f'<path d="M112,250 A42,42 0 0 0 100,218" fill="none" stroke="{LINE}" stroke-width="2"/>'
    b += f'<text x="118" y="238" class="lbl" style="fill:#0d3b44;font-weight:700">60°</text>'
    b += f'<path d="M358,250 A34,34 0 0 0 352,226" fill="none" stroke="{LINE}" stroke-width="2"/>'
    b += f'<text x="336" y="240" class="lbl" style="fill:#0d3b44;font-weight:700">x</text>'
    save("triangle-50-60-x.svg", b, w, h)


def growth():
    vals = [(50, "1428"), (100, ""), (175, ""), (275, "1433")]
    w, h = 560, 360
    x0, y0, pw, ph = 70, 50, 430, 240
    top = 300
    b = f'<line x1="{x0}" y1="{y0+ph}" x2="{x0+pw+20}" y2="{y0+ph}" stroke="{INK}" stroke-width="2"/>'
    b += f'<line x1="{x0}" y1="{y0+ph}" x2="{x0}" y2="{y0-10}" stroke="{INK}" stroke-width="2"/>'
    for v in [0, 50, 100, 150, 200, 250, 300]:
        y = y0 + ph - ph * v / top
        b += f'<line x1="{x0}" y1="{y:.1f}" x2="{x0+pw}" y2="{y:.1f}" stroke="{GRID}" stroke-width="1"/>'
        b += f'<text x="{x0-8}" y="{y+4:.1f}" text-anchor="end" class="small">{v}</text>'
    xs = [x0 + 70, x0 + 150, x0 + 240, x0 + 350]
    for (v, lab), x in zip(vals, xs):
        y = y0 + ph - ph * v / top
        b += f'<line x1="{x}" y1="{y0+ph}" x2="{x}" y2="{y:.1f}" stroke="{SHADE}" stroke-width="4"/>'
        b += f'<circle cx="{x}" cy="{y:.1f}" r="7" fill="#f7b7a3" stroke="{INK}" stroke-width="2"/>'
        b += f'<text x="{x}" y="{y-14:.1f}" text-anchor="middle" class="lbl" style="fill:#0d3b44;font-weight:700">{v}</text>'
        if lab:
            b += f'<text x="{x}" y="{y0+ph+22}" text-anchor="middle" class="lbl" style="fill:#0d3b44;font-weight:700">{lab}</text>'
    b += f'<text x="{w/2}" y="{h-16}" text-anchor="middle" class="small">Value by year</text>'
    save("growth-1428-1433.svg", b, w, h)


def subjects():
    data = [("BIO", 80, SHADE), ("MATH", 40, SHADE3), ("CHEM", 60, LINE), ("GRAMMAR", 60, SHADE2), ("HISTORY", 60, "#f2d16b")]
    w, h = 600, 340
    x0, y0, pw, ph = 60, 50, 520, 220
    top = 100
    b = f'<line x1="{x0}" y1="{y0+ph}" x2="{x0+pw}" y2="{y0+ph}" stroke="{INK}" stroke-width="2"/>'
    b += f'<line x1="{x0}" y1="{y0}" x2="{x0}" y2="{y0+ph}" stroke="{INK}" stroke-width="2"/>'
    for v in [0, 20, 40, 60, 80, 100]:
        y = y0 + ph - ph * v / top
        b += f'<line x1="{x0}" y1="{y:.1f}" x2="{x0+pw}" y2="{y:.1f}" stroke="{GRID}" stroke-width="1"/>'
        b += f'<text x="{x0-8}" y="{y+4:.1f}" text-anchor="end" class="small">{v}</text>'
    gw = pw / len(data)
    for i, (name, val, col) in enumerate(data):
        bh = ph * val / top
        bx = x0 + i * gw + gw * 0.22
        b += f'<rect x="{bx:.1f}" y="{y0+ph-bh:.1f}" width="{gw*0.56:.1f}" height="{bh:.1f}" fill="{col}" stroke="{INK}" stroke-width="1.5"/>'
        b += f'<text x="{bx+gw*0.28:.1f}" y="{y0+ph-bh-8:.1f}" text-anchor="middle" class="lbl" style="fill:#0d3b44;font-weight:700">{val}</text>'
        b += f'<text x="{x0+i*gw+gw/2:.1f}" y="{y0+ph+20}" text-anchor="middle" class="lbl" style="fill:#0d3b44">{name}</text>'
    b += f'<text x="{w/2}" y="{h-14}" text-anchor="middle" class="small">Student marks by subject (out of 100)</text>'
    save("subjects-bars.svg", b, w, h)


def table(name, title, headers, rows, w=640, colw=None, h=None):
    rh = 42
    top = 74
    h = h or (top + rh * len(rows) + 26)
    colw = colw or [w / len(headers)] * len(headers)
    b = f'<text x="{w/2}" y="28" text-anchor="middle" class="lbl" style="fill:#0d3b44;font-weight:700">{title}</text>'
    x = 20
    b += f'<rect x="20" y="{top-30}" width="{w-40}" height="{rh-8}" fill="{LINE}"/>'
    for i, hd in enumerate(headers):
        b += f'<text x="{x+colw[i]/2:.1f}" y="{top-4}" text-anchor="middle" class="lbl" style="fill:#ffffff;font-weight:700">{hd}</text>'
        x += colw[i]
    for ri, row in enumerate(rows):
        y = top + ri * rh
        if ri % 2 == 0:
            b += f'<rect x="20" y="{y-8}" width="{w-40}" height="{rh}" fill="#f2f8f9"/>'
        x = 20
        for ci, cell in enumerate(row):
            b += f'<text x="{x+colw[ci]/2:.1f}" y="{y+18}" text-anchor="middle" class="lbl" style="fill:#0d3b44">{cell}</text>'
            x += colw[ci]
    b += f'<rect x="20" y="{top-30}" width="{w-40}" height="{rh*len(rows)+22}" fill="none" stroke="{INK}" stroke-width="1.5"/>'
    save(name, b, w, h)


def main():
    population()
    pie_quarter()
    clothes()
    results_line()
    triangle_x()
    growth()
    subjects()
    table("company-sales.svg", "Company sales (thousands of riyals)",
          ["Month", "Wool", "Silk", "Cotton", "Cost"],
          [["July", "15", "12", "8", "15"],
           ["August", "20", "16", "10", "10"],
           ["September", "15", "15", "19", "5"],
           ["October", "14", "10", "14", "5"]],
          w=620, colw=[150, 100, 100, 110, 120])
    table("traffic-days.svg", "Cars on the road by day",
          ["Day", "Private", "Light", "Heavy"],
          [["Saturday", "80", "90", "70"],
           ["Sunday", "75", "60", "90"],
           ["Monday", "100", "70", "100"],
           ["Tuesday", "50", "50", "70"]],
          w=560, colw=[140, 110, 110, 110], h=300)
    print("diagrams:", len([f for f in os.listdir(OUT) if f.endswith('.svg')]))


if __name__ == "__main__":
    main()
