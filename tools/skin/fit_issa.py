# python3 -I tools/skin/fit_issa.py <ISSA xlsx> : prints the numbers of tools/skin/issa.ts and tools/skin/cie.ts.
# Data: International Skin Spectra Archive, doi:10.6084/m9.figshare.28228571 (CC BY 4.0). Not kept in the repository.
import math, re, sys, zipfile, xml.etree.ElementTree as ET

NS = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
z = zipfile.ZipFile(sys.argv[1])
strings = [''.join(t.text or '' for t in si.iter(NS + 't')) for si in ET.fromstring(z.read('xl/sharedStrings.xml'))]
rows = []
for row in ET.fromstring(z.read('xl/worksheets/sheet2.xml')).find(NS + 'sheetData'):
    out = {}
    for c in row:
        v = c.find(NS + 'v')
        if v is None:
            continue
        n = 0
        for ch in re.match('[A-Z]+', c.get('r')).group():
            n = n * 26 + ord(ch) - 64
        out[n - 1] = strings[int(v.text)] if c.get('t') == 's' else v.text
    rows.append(out)

WL = range(400, 710, 10)
column = lambda w: 13 + (w - 360) // 10
SPECULAR = 0.028  # surface reflection included in these readings (assumption)

def table(label):
    row = next(r for r in rows if r.get(11) == label)
    return [float(row[column(w)]) for w in WL]

cmf = [table(n) for n in ('xbar2', 'ybar2', 'zbar2', 'illD65')]

# cheek, cheek bone, chin, ear lobe, forehead, neck, nose tip
face = []
for r in rows[12:]:
    if r.get(6) in ('2', '3', '4', '5', '6', '8', '9') and all(column(w) in r for w in WL):
        face.append([-math.log(max(0.01, float(r[column(w)]) / 100 - SPECULAR)) for w in WL])
n, k = len(face), len(list(WL))
mean = [sum(a[i] for a in face) / n for i in range(k)]
red = [i for i, w in enumerate(WL) if w >= 650]
melanin = [sum(a[i] for i in red) / len(red) for a in face]
mm = sum(melanin) / n
var = sum((m - mm) ** 2 for m in melanin)
am = [sum((melanin[s] - mm) * (face[s][i] - mean[i]) for s in range(n)) / var for i in range(k)]
rest = [[face[s][i] - mean[i] - am[i] * (melanin[s] - mm) for i in range(k)] for s in range(n)]
# Blood: what remains in the haemoglobin bands (530-580 nm) against the red.
bands = [i for i, w in enumerate(WL) if 530 <= w <= 580]
blood = [sum(r[i] for i in bands) / len(bands) for r in rest]
sd = math.sqrt(sum(b * b for b in blood) / n)
blood = [b / sd for b in blood]
ah = [sum(blood[s] * rest[s][i] for s in range(n)) / sum(b * b for b in blood) for i in range(k)]
ordered = sorted(melanin)

fmt = lambda v, d=4: '[' + ', '.join(f'{x:.{d}f}' for x in v) + ']'
print('spectra', n)
print('mean', fmt([mean[i] for i in range(k)]))
print('melanin', fmt(am))
print('blood', fmt(ah))
print('melanin index percentiles 0.5 / 50 / 99.5, mean', ordered[int(0.005 * n)], ordered[n // 2], ordered[int(0.995 * n)], mm)
for name, v in zip(('x', 'y', 'z', 'd65'), cmf):
    print(name, fmt(v))

def lab(spectrum):
    X, Y, Z = [sum(cmf[j][i] * cmf[3][i] * spectrum[i] for i in range(k)) / sum(cmf[1][i] * cmf[3][i] for i in range(k)) for j in range(3)]
    white = [sum(cmf[j][i] * cmf[3][i] for i in range(k)) / sum(cmf[1][i] * cmf[3][i] for i in range(k)) for j in range(3)]
    f = lambda t: t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116
    fx, fy, fz = f(X / white[0]), f(Y / white[1]), f(Z / white[2])
    return 116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)

labs = [lab([math.exp(-a) + SPECULAR for a in s]) for s in face]
for c, name in enumerate(('L', 'a', 'b')):
    v = sorted(l[c] for l in labs)
    print(name, 'measured percentiles 0 / 0.5 / 50 / 99.5 / 100', [round(v[int(p * (n - 1))], 1) for p in (0, 0.005, 0.5, 0.995, 1)])
