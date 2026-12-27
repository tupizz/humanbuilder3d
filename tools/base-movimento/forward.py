"""How the body travels within one stride of a run, in people and in ours by the same sums:
python -I -B forward.py  ->  a table (after dump.ts run engine, dump.ts run learned)

The centre of mass is summed from the joints with the shares of de Leva (1996), as src/motion/solver.ts does it. One value
for each person, the median of the strides; then the median, the least and the most over people.
"""
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)  # python -I leaves it out
import people
import strides as S
from learn import RUNS
from rules import straight

LIMBS = (('shoulder', 'elbow', 0.57, 0.027), ('elbow', 'wrist', 0.46, 0.022), ('hip', 'knee', 0.41, 0.142), ('knee', 'ankle', 0.44, 0.043), ('ankle', 'toe', 0.5, 0.014))


def mass(r):
    c = 0.435 * (r['hip'].mean(0) + 0.52 * (r['shoulder'].mean(0) - r['hip'].mean(0))) + 0.068 * (r['head'] + [0, 0.05, 0])
    for a, b, share, m in LIMBS:
        c = c + m * (r[a] + share * (r[b] - r[a])).sum(0)
    return c / (0.435 + 0.068 + 2 * sum(q[3] for q in LIMBS))


def strides(r):
    rate, c = r['rate'], mass(r)
    v = np.gradient(c, axis=0) * rate
    head, hips = np.gradient(r['head'], axis=0)[:, 2] * rate, np.gradient(r['pelvis'], axis=0)[:, 2] * rate
    fall = np.gradient(v[:, 1]) * rate
    out = []
    events = sorted((t, s) for s in range(2) for t in r['strikes'][s])
    for (t0, s), (t1, o) in zip(events, events[1:]):
        off = [t for t in r['offs'][s] if t0 < t < t1]
        if s == o or not 0.2 < t1 - t0 < 0.55 or len(off) != 1 or t1 * rate > len(c) - 2 or t1 - off[0] < 0.02:
            continue
        a, b, f = int(round(t0 * rate)), int(round(t1 * rate)), int(round(off[0] * rate))
        speed = (c[b, 2] - c[a, 2]) / (b - a) * rate
        if speed < 2.2:
            continue
        # over one step, less the change that lasts
        wave = lambda q: float(np.ptp(q[a:b + 1] - np.linspace(q[a], q[b], b - a + 1))) / speed * 100
        air = slice(f + 1, b)  # the ticks of leaving and landing belong to neither
        out.append({'speed, m/s': speed, 'mass, % of the speed': wave(v[:, 2]), 'hips, % of the speed': wave(hips), 'head, % of the speed': wave(head),
                    'in the air, % of the speed': float(np.ptp(v[air, 2])) / speed * 100 if b - f > 3 else None, 'falls at, g': float(-np.median(fall[air])) / 9.81 if b - f > 3 else None,
                    'flight, ms': (t1 - off[0]) * 1000, 'floor, ms': (off[0] - t0) * 1000, 'mass up and down, cm': float(np.ptp(c[a:b + 1, 1])) * 100, 'hips up and down, cm': float(np.ptp(r['pelvis'][a:b + 1, 1])) * 100,
                    'head up and down, cm': float(np.ptp(r['head'][a:b + 1, 1])) * 100, 'foot ahead of the mass at landing, cm': float(r['ankle'][o][b, 2] - c[b, 2]) * 100, 'foot behind it as it leaves, cm': float(c[f, 2] - r['ankle'][s][f, 2]) * 100,
                    'hips ahead of the mass, cm': float((r['pelvis'][a:b + 1, 2] - c[a:b + 1, 2]).mean()) * 100})
        # the foot that swings past the one on the floor, and its knee
        swing = slice(a, b + 1)
        toe, ball = r['toe'][o][:, 1], np.percentile(r['toe'][o][:, 1], 3)
        lean = lambda p, q: np.arctan2(q[:, 2] - p[:, 2], p[:, 1] - q[:, 1])
        knee = np.degrees(lean(r['hip'][o], r['knee'][o]) - lean(r['knee'][o], r['ankle'][o]))
        passing = a + int(np.argmin(abs(r['ankle'][o][swing, 2] - r['pelvis'][swing, 2])))
        out[-1].update({'ball of the foot as it passes, cm': float(toe[passing] - ball) * 100, 'ankle as it passes, cm': float(r['ankle'][o][passing, 1] - np.percentile(r['ankle'][o][:, 1], 3)) * 100, 'knee at most, degrees': float(knee[swing].max())})
    return out


def cell(rows, k):
    who = {}
    for w, r in rows:
        if r.get(k) is not None:
            who.setdefault(w, []).append(r[k])
    v = [np.median(x) for x in who.values()]
    return (np.median(v), min(v), max(v), len(v)) if v else (np.nan,) * 3 + (0,)


if __name__ == '__main__':
    kept, sides = f'{HERE}/../../out/base-movimento/forward-recorded.json', {'recorded': []}
    if os.path.exists(kept):  # reading the archive is the slow part; delete the file to read it again
        sides['recorded'] = json.load(open(kept))
    else:
        for n in RUNS:
            r = people.bvh(n)
            r.update(S.contacts(r, 0.05, 2.0))
            sides['recorded'] += [(r['who'], q) for q in strides(straight(r))]
        json.dump(sides['recorded'], open(kept, 'w'))
    for kind in ('engine', 'learned'):
        for speed in sys.argv[1:] or ['']:
            for rec in json.load(open(f'{HERE}/../../out/base-movimento/dump/run-{kind}{speed and "-" + speed}.json')):
                rec = {k: np.array(v) if isinstance(v, list) and k not in ('strikes', 'offs') else v for k, v in rec.items()}
                sides.setdefault(f'{kind} {speed}', []).extend((rec['who'], q) for q in strides(rec))
    print(f"{'':40s}" + ''.join(f'{k:>26s}' for k in sides))
    for k in sides['recorded'][0][1]:
        print(f'{k:40s}' + ''.join('{:9.1f} ({:6.1f},{:6.1f}) {:d}'.format(*cell(rows, k)) for rows in sides.values()))
