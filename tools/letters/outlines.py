"""Makes site/home/letters.json: the outlines of the capitals and numbers of Anton, with the kerning between them, for the large words of the start.

uv run --no-project --with fonttools --with uharfbuzz python -I tools/letters/outlines.py Anton-Regular.ttf site/home/letters.json
The font comes from https://github.com/google/fonts/tree/main/ofl/anton
"""
import json, sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
import uharfbuzz as hb
path, to = sys.argv[1:3]
font = TTFont(path); upem = font['head'].unitsPerEm; cmap = font.getBestCmap(); glyphs = font.getGlyphSet()
letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZÁÂÃÀÉÊÍÓÔÕÚÜÇÑ0123456789 -'.,"
out = {}
face = hb.Face(hb.Blob.from_file_path(path)); hbf = hb.Font(face)
def wide(text):
    b = hb.Buffer(); b.add_str(text); b.guess_segment_properties(); hb.shape(hbf, b, {'kern': True}); return sum(p.x_advance for p in b.glyph_positions)
k = 1000 / upem
for c in letters:
    pen = SVGPathPen(glyphs, ntos=lambda v: str(round(v)))
    glyphs[cmap[ord(c)]].draw(TransformPen(pen, (k, 0, 0, -k, 0, 0)))
    out[c] = [round(wide(c) * k), pen.getCommands()]
kern = {a + b: d for a in letters for b in letters if abs(d := round((wide(a + b) - wide(a) - wide(b)) * k)) > 3}
cap = round(font['OS/2'].sCapHeight * k)
json.dump({'capital': cap, 'kern': kern, 'letters': out}, open(to, 'w'), ensure_ascii=False, separators=(',', ':'))
print(cap, len(kern), {c: out[c][0] for c in 'AIZ'})
