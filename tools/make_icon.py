"""Erzeugt public/icon.svg (Schrift als Pfade, unabhängig von installierten Schriften).
Danach PNGs rendern: node tools/render_icons.js
Motiv: weiße Hantelscheibe auf dunkelgrünem Grund, oben "JV", unten "Coaching" in Grün."""
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen
import pathlib

FONT = "/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf"
FONT2 = "/usr/share/fonts/opentype/inter/Inter-Bold.otf"
BG, PLATE, RIM, HUB, GREEN = "#1f5a43", "#ffffff", "#dfe5df", "#eef2ee", "#2f7d57"


def text_path(font_file, text, size, cx, baseline, tracking=0):
    f = TTFont(font_file)
    gs, cmap, upm = f.getGlyphSet(), f.getBestCmap(), f["head"].unitsPerEm
    hmtx = f["hmtx"]
    names = [cmap[ord(c)] for c in text]
    total = sum(hmtx[n][0] for n in names) + tracking * (len(names) - 1)
    s = size / upm
    x = cx - total * s / 2
    out = []
    for n in names:
        pen = SVGPathPen(gs)
        gs[n].draw(pen)
        d = pen.getCommands()
        if d:
            out.append(f'<path transform="translate({x:.2f} {baseline}) scale({s:.5f} {-s:.5f})" d="{d}"/>')
        x += (hmtx[n][0] + tracking) * s
    return "".join(out)


def arc_path(font_file, text, size, radius, bottom=False, tracking=0):
    """Glyphen entlang eines Kreises um die Bildmitte. Oben: Grundlinie innen, Buchstaben zeigen nach außen.
    Unten: Grundlinie außen, Buchstaben zeigen zur Mitte, Lesen von links nach rechts."""
    import math
    f = TTFont(font_file)
    gs, cmap, upm = f.getGlyphSet(), f.getBestCmap(), f["head"].unitsPerEm
    hmtx = f["hmtx"]
    sc = size / upm
    names = [cmap[ord(ch)] for ch in text]
    adv = [hmtx[n][0] * sc for n in names]
    total = sum(adv) + tracking * (len(names) - 1)
    pos, out = -total / 2, []
    for n, w in zip(names, adv):
        mid = pos + w / 2
        ang = math.degrees(mid / radius)
        pen = SVGPathPen(gs)
        gs[n].draw(pen)
        d = pen.getCommands()
        if d:
            if bottom:
                t = f"translate(256 256) rotate({-ang:.3f}) translate({-w/2:.2f} {radius}) scale({sc:.5f} {-sc:.5f})"
            else:
                t = f"translate(256 256) rotate({ang:.3f}) translate({-w/2:.2f} {-radius}) scale({sc:.5f} {-sc:.5f})"
            out.append(f'<path transform="{t}" d="{d}"/>')
        pos += w + tracking
    return "".join(out)


c = 256
svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
<rect width="512" height="512" fill="{BG}"/>
<circle cx="{c}" cy="{c}" r="202" fill="{PLATE}"/>
<circle cx="{c}" cy="{c}" r="186" fill="none" stroke="{RIM}" stroke-width="3"/>
<circle cx="{c}" cy="{c}" r="166" fill="none" stroke="{RIM}" stroke-width="3"/>
<circle cx="{c}" cy="{c}" r="62" fill="{HUB}" stroke="{RIM}" stroke-width="3"/>
<circle cx="{c}" cy="{c}" r="44" fill="none" stroke="{RIM}" stroke-width="3"/>
<circle cx="{c}" cy="{c}" r="26" fill="{BG}"/>
<g fill="{GREEN}">{arc_path(FONT, "JV", 80, 98, tracking=-10)}{arc_path(FONT2, "Coaching", 42, 150, bottom=True, tracking=2)}</g>
</svg>
'''
pathlib.Path(__file__).resolve().parent.parent.joinpath("public/icon.svg").write_text(svg)
print("icon.svg geschrieben")
