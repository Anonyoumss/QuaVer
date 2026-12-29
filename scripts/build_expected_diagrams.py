#!/usr/bin/env python3
"""Generate clean SVG diagrams for the Expected Questions module (mod-q8)."""
import math
import os

OUT = os.path.join(os.path.dirname(__file__), "..", "public", "expected-images")
os.makedirs(OUT, exist_ok=True)

INK = "#0d3b44"
LINE = "#0f5e6b"
SHADE = "#f3a683"
SHADE2 = "#7fd1c7"
PAPER = "#ffffff"
GRID = "#d7e3e5"

def wrap(body, w=440, h=320):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">'
        f'<defs><style>'
        f'text{{font-family:"DejaVu Sans",Arial,sans-serif;fill:{INK};font-size:15px}}'
        f'.lbl{{font-size:14px;fill:{INK}}}'
        f'.small{{font-size:12px;fill:#4b6a70}}'
        f'.bold{{font-weight:700}}'
        f'</style></defs>'
        f'<rect width="{w}" height="{h}" fill="{PAPER}"/>'
        f'{body}</svg>'
    )

def pt(cx, cy, r, deg):
    a = math.radians(deg)
    return cx + r * math.cos(a), cy + r * math.sin(a)

def arc(cx, cy, r, a0, a1):
    """SVG arc path command from screen angle a0 to a1 (degrees, clockwise positive)."""
    x0, y0 = pt(cx, cy, r, a0)
    x1, y1 = pt(cx, cy, r, a1)
    large = 1 if (a1 - a0) % 360 > 180 else 0
    return f"M{x0:.2f},{y0:.2f} A{r},{r} 0 {large} 1 {x1:.2f},{y1:.2f}"

def sector(cx, cy, r, a0, a1, fill, label=None, lr=0.62):
    d = f"M{cx},{cy} L{pt(cx,cy,r,a0)[0]:.2f},{pt(cx,cy,r,a0)[1]:.2f} " + arc(cx, cy, r, a0, a1)[arc(cx, cy, r, a0, a1).find("A"):]
    d = f"M{cx},{cy} " + arc(cx, cy, r, a0, a1) + " Z"
    out = f'<path d="{d}" fill="{fill}" stroke="#ffffff" stroke-width="2"/>'
    if label:
        mx, my = pt(cx, cy, r * lr, (a0 + a1) / 2)
        out += f'<text x="{mx:.1f}" y="{my:.1f}" text-anchor="middle" dominant-baseline="middle" class="lbl bold">{label}</text>'
    return out

def pie(filename, slices, legend, w=460, h=320):
    cx, cy, r = 150, 160, 115
    a = -90.0
    body = ""
    for frac, color, label in slices:
        sweep = 360.0 * frac
        body += sector(cx, cy, r, a, a + sweep, color, label)
        a += sweep
    body += f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="none" stroke="{INK}" stroke-width="2"/>'
    ly = 70
    for color, text in legend:
        body += f'<rect x="300" y="{ly-12}" width="16" height="16" rx="3" fill="{color}" stroke="{INK}" stroke-width="1"/>'
        body += f'<text x="324" y="{ly+1}" class="lbl">{text}</text>'
        ly += 32
    open(os.path.join(OUT, filename), "w").write(wrap(body, w, h))

# 1. Square side 4 with 4 inward semicircles, shaded petals (8π − 16)
s = 200
x0, y0 = 110, 60
c = s / 2
cx, cy = x0 + c, y0 + c
bl = (f"M{x0},{y0+s} A{c},{c} 0 0 1 {cx},{cy} A{c},{c} 0 0 1 {x0},{y0+s} Z")
body = f'<rect x="{x0}" y="{y0}" width="{s}" height="{s}" fill="#f4fafb" stroke="{INK}" stroke-width="3"/>'
# four semicircular arcs
body += f'<path d="M{x0},{y0+s} A{c},{c} 0 0 1 {x0+s},{y0+s}" fill="none" stroke="{LINE}" stroke-width="2.5"/>'
body += f'<path d="M{x0},{y0} A{c},{c} 0 0 0 {x0+s},{y0}" fill="none" stroke="{LINE}" stroke-width="2.5"/>'
body += f'<path d="M{x0},{y0} A{c},{c} 0 0 1 {x0},{y0+s}" fill="none" stroke="{LINE}" stroke-width="2.5"/>'
body += f'<path d="M{x0+s},{y0} A{c},{c} 0 0 0 {x0+s},{y0+s}" fill="none" stroke="{LINE}" stroke-width="2.5"/>'
for tr in ["", f'transform="translate({2*cx},0) scale(-1,1)"', f'transform="translate(0,{2*cy}) scale(1,-1)"', f'transform="translate({2*cx},{2*cy}) scale(-1,-1)"']:
    body += f'<path d="{bl}" fill="{SHADE}" fill-opacity="0.9" stroke="{INK}" stroke-width="1.5" {tr}/>'
body += f'<text x="{cx}" y="{y0+s+40}" text-anchor="middle" class="lbl bold">Square side = 4 cm</text>'
body += f'<text x="{cx}" y="{y0+s+62}" text-anchor="middle" class="small">Shaded = 4 petals made by the semicircles</text>'
open(os.path.join(OUT, "square-4-semicircles.svg"), "w").write(wrap(body, 440, 350))

# 2. Square side 10 with inscribed circle, two opposite corners shaded (10.75)
body = f'<rect x="110" y="50" width="200" height="200" fill="#f4fafb" stroke="{INK}" stroke-width="3"/>'
body += f'<circle cx="210" cy="150" r="100" fill="#ffffff" stroke="{LINE}" stroke-width="2.5"/>'
body += f'<path d="M110,250 L110,150 A100,100 0 0 0 210,250 Z" fill="{SHADE}" stroke="{INK}" stroke-width="1.5"/>'
body += f'<path d="M310,50 L310,150 A100,100 0 0 0 210,50 Z" fill="{SHADE}" stroke="{INK}" stroke-width="1.5"/>'
body += f'<text x="210" y="282" text-anchor="middle" class="lbl bold">Square side = 10 cm</text>'
body += f'<text x="210" y="304" text-anchor="middle" class="small">Circle is inscribed (diameter = 10 cm). Two opposite corners are shaded.</text>'
open(os.path.join(OUT, "square-circle-corners.svg"), "w").write(wrap(body, 440, 330))

# 3 & 4. Triangle with midsegments
A, B, C = (220, 40), (70, 270), (370, 270)
D = ((A[0] + B[0]) / 2, (A[1] + B[1]) / 2)
E = ((B[0] + C[0]) / 2, (B[1] + C[1]) / 2)
F = ((A[0] + C[0]) / 2, (A[1] + C[1]) / 2)
def poly(pts, fill, stroke=INK, sw=2, fo=1):
    d = " ".join(f"{p[0]:.1f},{p[1]:.1f}" for p in pts)
    return f'<polygon points="{d}" fill="{fill}" fill-opacity="{fo}" stroke="{stroke}" stroke-width="{sw}"/>'
base = poly([A, B, C], "#f4fafb", INK, 3)
body = base + f'<path d="M{D[0]:.1f},{D[1]:.1f} L{E[0]:.1f},{E[1]:.1f} L{F[0]:.1f},{F[1]:.1f} Z" fill="none" stroke="{LINE}" stroke-width="2"/>'
# half: shade bottom-left and bottom-right small triangles
body += poly([B, D, E], SHADE) + poly([C, E, F], SHADE2)
body += f'<text x="220" y="300" text-anchor="middle" class="lbl bold">Total area = 60 cm²</text>'
body += f'<text x="220" y="322" text-anchor="middle" class="small">Midpoints joined; 2 of the 4 equal triangles are shaded.</text>'
open(os.path.join(OUT, "triangle-midsegments-half.svg"), "w").write(wrap(body, 460, 350))

body = base + f'<path d="M{D[0]:.1f},{D[1]:.1f} L{E[0]:.1f},{E[1]:.1f} L{F[0]:.1f},{F[1]:.1f} Z" fill="none" stroke="{LINE}" stroke-width="2"/>'
body += poly([D, E, F], SHADE)
body += f'<text x="220" y="300" text-anchor="middle" class="lbl bold">Total area = 24 cm²</text>'
body += f'<text x="220" y="322" text-anchor="middle" class="small">Midpoints joined; shaded = 1 of the 4 equal triangles.</text>'
open(os.path.join(OUT, "triangle-midsegments-one.svg"), "w").write(wrap(body, 460, 350))

# 5. Triangle with base angles 50 and 60, apex x
body = poly([(220, 40), (70, 270), (370, 270)], "#f4fafb", INK, 3)
body += f'<text x="220" y="72" text-anchor="middle" class="lbl bold" font-size="18">x</text>'
body += f'<text x="106" y="252" text-anchor="middle" class="lbl bold">50°</text>'
body += f'<text x="330" y="252" text-anchor="middle" class="lbl bold">60°</text>'
body += f'<text x="220" y="294" text-anchor="middle" class="small">Angles of the triangle</text>'
open(os.path.join(OUT, "triangle-angles-50-60.svg"), "w").write(wrap(body, 440, 310))

# 6. Concentric circles, centre M, lines AF and BC, angle AMB = 120
cx, cy = 220, 160
ro, ri = 110, 55
body = f'<circle cx="{cx}" cy="{cy}" r="{ro}" fill="#f4fafb" stroke="{INK}" stroke-width="2.5"/>'
body += f'<circle cx="{cx}" cy="{cy}" r="{ri}" fill="#ffffff" stroke="{LINE}" stroke-width="2"/>'
A_ = (cx, cy - ro)
F_ = (cx, cy + ro)
B_ = pt(cx, cy, ro, 30)
C_ = pt(cx, cy, ri, 30)
body += f'<line x1="{A_[0]}" y1="{A_[1]}" x2="{F_[0]}" y2="{F_[1]}" stroke="{INK}" stroke-width="2"/>'
body += f'<line x1="{B_[0]:.1f}" y1="{B_[1]:.1f}" x2="{C_[0]:.1f}" y2="{C_[1]:.1f}" stroke="{INK}" stroke-width="2"/>'
for p, lab, dx, dy in [(A_, "A", -14, -6), (F_, "F", -14, 14), (B_, "B", 8, 4), (C_, "C", 10, 2)]:
    body += f'<text x="{p[0]+dx:.1f}" y="{p[1]+dy:.1f}" class="lbl bold">{lab}</text>'
body += f'<circle cx="{cx}" cy="{cy}" r="3.5" fill="{INK}"/><text x="{cx-16}" y="{cy+20}" class="lbl bold">M</text>'
# angle AMB arc from -90 to 30
body += f'<path d="{arc(cx, cy, 40, -90, 30)}" fill="none" stroke="#c0392b" stroke-width="2"/>'
body += f'<text x="{cx-58}" y="{cy-14}" class="lbl bold" fill="#c0392b">120°</text>'
# angle FMC arc from 30 to 90
body += f'<path d="{arc(cx, cy, 30, 30, 90)}" fill="none" stroke="#1b7f79" stroke-width="2"/>'
body += f'<text x="{cx+30}" y="{cy+42}" class="lbl bold" fill="#1b7f79">?</text>'
body += f'<text x="220" y="304" text-anchor="middle" class="small">A, M, F are collinear. B, M, C are collinear.</text>'
open(os.path.join(OUT, "concentric-angles.svg"), "w").write(wrap(body, 440, 330))

# 7. Grades pie: Excellent 25, Very good 35, Pass 15, Bad 15, Fail 10
pie("grades-pie.svg", [
    (0.25, "#0f7c82", "25%"),
    (0.35, "#3aa8a0", "35%"),
    (0.15, "#8fd3c8", "15%"),
    (0.15, "#f3a683", "15%"),
    (0.10, "#c9d6d8", "10%"),
], [("#0f7c82", "Excellent 25%"), ("#3aa8a0", "Very good 35%"), ("#8fd3c8", "Pass 15%"), ("#f3a683", "Bad 15%"), ("#c9d6d8", "Fail 10%")])

# 9. Languages pie for 800 students
pie("languages-pie.svg", [
    (0.30, "#0f7c82", "30%"),
    (0.50, "#3aa8a0", "50%"),
    (0.20, "#c9d6d8", "20%"),
], [("#0f7c82", "English 30%"), ("#3aa8a0", "Arabic 50%"), ("#c9d6d8", "Other 20%")])

# 8. Pilgrims bar chart 1416-1421: 100,120,110,100,120,130 (thousands)
years = ["1416", "1417", "1418", "1419", "1420", "1421"]
vals = [100, 120, 110, 100, 120, 130]
W, H = 520, 340
left, bottom, top = 70, 270, 50
chart_h = bottom - top
body = f'<line x1="{left}" y1="{bottom}" x2="{W-30}" y2="{bottom}" stroke="{INK}" stroke-width="2"/>'
body += f'<line x1="{left}" y1="{top}" x2="{left}" y2="{bottom}" stroke="{INK}" stroke-width="2"/>'
for g in range(0, 141, 20):
    y = bottom - chart_h * g / 140
    body += f'<line x1="{left}" y1="{y:.1f}" x2="{W-30}" y2="{y:.1f}" stroke="{GRID}" stroke-width="1"/>'
    body += f'<text x="{left-8}" y="{y+4:.1f}" text-anchor="end" class="small">{g}</text>'
bw = 42
for i, (yr, v) in enumerate(zip(years, vals)):
    x = left + 30 + i * 68
    h = chart_h * v / 140
    body += f'<rect x="{x}" y="{bottom-h:.1f}" width="{bw}" height="{h:.1f}" rx="3" fill="#3aa8a0" stroke="{INK}" stroke-width="1.5"/>'
    body += f'<text x="{x+bw/2}" y="{bottom-h-6:.1f}" text-anchor="middle" class="small bold">{v}</text>'
    body += f'<text x="{x+bw/2}" y="{bottom+18}" text-anchor="middle" class="small">{yr}</text>'
body += f'<text x="{W/2}" y="24" text-anchor="middle" class="lbl bold">Pilgrims (thousands) by year</text>'
body += f'<text x="{W/2}" y="{H-16}" text-anchor="middle" class="small">Hajj seasons 1416–1421 (values in thousands)</text>'
open(os.path.join(OUT, "pilgrims-bars.svg"), "w").write(wrap(body, W, H))

# 10. Marks table
marks = [4, 5, 6, 7, 8, 9, 10]
students = [2, 5, 3, 2, 3, 4, 1]
W, H = 660, 220
x0, y0 = 30, 50
cw, rh = 70, 52
body = f'<text x="{W/2}" y="30" text-anchor="middle" class="lbl bold">Marks of 20 students</text>'
body += f'<rect x="{x0}" y="{y0}" width="{cw}" height="{rh}" fill="#e7f3f3" stroke="{INK}" stroke-width="1.5"/>'
body += f'<text x="{x0+cw/2}" y="{y0+31}" text-anchor="middle" class="lbl bold" font-size="13">Mark</text>'
for i, m in enumerate(marks):
    x = x0 + cw + i * cw
    body += f'<rect x="{x}" y="{y0}" width="{cw}" height="{rh}" fill="#e7f3f3" stroke="{INK}" stroke-width="1.5"/>'
    body += f'<text x="{x+cw/2}" y="{y0+31}" text-anchor="middle" class="lbl bold">{m}</text>'
body += f'<rect x="{x0}" y="{y0+rh}" width="{cw}" height="{rh}" fill="#f4fafb" stroke="{INK}" stroke-width="1.5"/>'
body += f'<text x="{x0+cw/2}" y="{y0+rh+31}" text-anchor="middle" class="lbl bold" font-size="12">Students</text>'
for i, n in enumerate(students):
    x = x0 + cw + i * cw
    body += f'<rect x="{x}" y="{y0+rh}" width="{cw}" height="{rh}" fill="#ffffff" stroke="{INK}" stroke-width="1.5"/>'
    body += f'<text x="{x+cw/2}" y="{y0+rh+31}" text-anchor="middle" class="lbl">{n}</text>'
open(os.path.join(OUT, "marks-table.svg"), "w").write(wrap(body, W, H))

# 11. Concentric circles: small area 36π, gap 2 cm
body = f'<circle cx="160" cy="150" r="104" fill="#f4fafb" stroke="{INK}" stroke-width="3"/>'
body += f'<circle cx="160" cy="150" r="78" fill="{SHADE2}" fill-opacity="0.75" stroke="{LINE}" stroke-width="2"/>'
body += f'<line x1="160" y1="150" x2="238" y2="150" stroke="{INK}" stroke-width="1.5" stroke-dasharray="4 4"/>'
body += f'<line x1="238" y1="150" x2="264" y2="150" stroke="#c0392b" stroke-width="3"/>'
body += f'<text x="150" y="142" text-anchor="middle" class="lbl bold">Small area</text>'
body += f'<text x="150" y="162" text-anchor="middle" class="lbl bold">36π cm²</text>'
body += f'<text x="272" y="146" class="small bold" fill="#c0392b">2 cm</text>'
body += f'<text x="272" y="164" class="small">gap</text>'
body += f'<text x="330" y="90" class="lbl">Find the area</text><text x="330" y="110" class="lbl">of the large</text><text x="330" y="130" class="lbl">circle.</text>'
open(os.path.join(OUT, "circle-36pi.svg"), "w").write(wrap(body, 470, 310))

# 12. Equilateral triangle side 12 with midsegments, top small triangle shaded
side = 240
A, B, C = (260, 30), (260 - side / 2, 30 + side * math.sqrt(3) / 2), (260 + side / 2, 30 + side * math.sqrt(3) / 2)
D = ((A[0] + B[0]) / 2, (A[1] + B[1]) / 2)
E = ((B[0] + C[0]) / 2, (B[1] + C[1]) / 2)
F = ((A[0] + C[0]) / 2, (A[1] + C[1]) / 2)
body = poly([A, B, C], "#f4fafb", INK, 3)
body += f'<path d="M{D[0]:.1f},{D[1]:.1f} L{E[0]:.1f},{E[1]:.1f} L{F[0]:.1f},{F[1]:.1f} Z" fill="none" stroke="{LINE}" stroke-width="2"/>'
body += poly([A, D, F], SHADE)
body += f'<text x="{A[0]-14}" y="{A[1]+22}" text-anchor="end" class="lbl bold">12 cm</text>'
body += f'<text x="260" y="{C[1]+30}" text-anchor="middle" class="small">Midpoints of the sides are joined. Top small triangle is shaded.</text>'
open(os.path.join(OUT, "equilateral-12.svg"), "w").write(wrap(body, 520, 290))

# 13. 10 equal circles along the diameter of a large circle
cx, cy, R = 250, 150, 120
r = R / 10
body = f'<circle cx="{cx}" cy="{cy}" r="{R}" fill="#f4fafb" stroke="{INK}" stroke-width="3"/>'
body += f'<line x1="{cx-R}" y1="{cy}" x2="{cx+R}" y2="{cy}" stroke="{LINE}" stroke-width="1.5" stroke-dasharray="5 4"/>'
for i in range(10):
    x = cx - R + r + i * 2 * r
    body += f'<circle cx="{x:.1f}" cy="{cy}" r="{r:.1f}" fill="{SHADE2}" stroke="{INK}" stroke-width="1.3"/>'
body += f'<text x="{cx}" y="{cy-R-14}" text-anchor="middle" class="lbl bold">Large diameter = 100 cm</text>'
body += f'<text x="{cx}" y="{cy+R+28}" text-anchor="middle" class="small">10 congruent non-overlapping circles are drawn along the diameter.</text>'
open(os.path.join(OUT, "circles-10-diameter.svg"), "w").write(wrap(body, 520, 310))

# 14. Rectangle with diagonal, shaded lower triangle
body = f'<rect x="80" y="50" width="280" height="160" fill="#f4fafb" stroke="{INK}" stroke-width="3"/>'
body += poly([(80, 210), (360, 210), (360, 50)], SHADE)
body += f'<line x1="80" y1="210" x2="360" y2="50" stroke="{INK}" stroke-width="2"/>'
body += f'<text x="220" y="242" text-anchor="middle" class="small">A diagonal divides the rectangle into two triangles.</text>'
open(os.path.join(OUT, "rect-diagonal.svg"), "w").write(wrap(body, 440, 270))

# 15. Rectangle perimeter 28, five equal parts of height 4
body = f'<rect x="80" y="70" width="300" height="140" fill="#f4fafb" stroke="{INK}" stroke-width="3"/>'
for i in range(1, 5):
    body += f'<line x1="{80 + i*60}" y1="70" x2="{80 + i*60}" y2="210" stroke="{LINE}" stroke-width="1.5"/>'
for i in range(1, 6):
    body += f'<text x="{80 + i*60 - 30}" y="236" text-anchor="middle" class="small">?</text>'
body += f'<text x="62" y="146" text-anchor="middle" class="lbl bold">4</text>'
body += f'<text x="52" y="146" text-anchor="middle" class="lbl bold">4</text>'
body += f'<text x="230" y="278" text-anchor="middle" class="small">5 equal parts. Perimeter = 28 cm. Side = 4 cm.</text>'
open(os.path.join(OUT, "rectangle-5-parts.svg"), "w").write(wrap(body, 470, 310))

print("Built", len([f for f in os.listdir(OUT) if f.endswith('.svg')]), "diagrams in", OUT)
