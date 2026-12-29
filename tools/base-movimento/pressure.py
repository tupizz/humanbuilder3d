"""Where the floor pushes, asked of recorded people the way src/motion/analyse.ts asks it of ours: python -I -B pressure.py

The path of the mass, its second difference over a tenth of a second, and how far outside the soles on the floor the line
of that force meets the ground. A person's force cannot come from outside their feet, so what is read here is how far the
sum itself can be trusted. Prints the share of time outside by more than 5 cm, and the furthest of each person.
"""
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)  # python -I leaves it out
import people
import strides as S
from forward import mass
from pieces import PIECES


def cross(o, a, b):
    return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])


def hull(points):
    p = sorted(map(tuple, points))
    lo, up = [], []
    for out, q in ((lo, p), (up, p[::-1])):
        for x in q:
            while len(out) > 1 and cross(out[-2], out[-1], x) <= 0:
                out.pop()
            out.append(x)
    return np.array(lo[:-1] + up[:-1])


def outside(at, h):
    if all(cross(h[i], h[(i + 1) % len(h)], at) >= 0 for i in range(len(h))):
        return 0.0
    best = 9.0
    for a, b in zip(h, np.roll(h, -1, 0)):
        t = np.clip(np.dot(at - a, b - a) / max(1e-12, np.dot(b - a, b - a)), 0, 1)
        best = min(best, float(np.hypot(*(a + t * (b - a) - at))))
    return best


def read(r, down):
    """[seconds, outside, up] for every moment with a foot on the floor."""
    c, rate = mass(r), r['rate']
    w, out = max(1, round(rate / 20)), []
    floor = min(np.percentile(r[k][s][:, 1], 3) for k in ('heel', 'toe') for s in range(2))
    for i in range(w, len(c) - w, max(1, round(rate / 60))):
        on = [s for s in range(2) if down[s][i]]
        if not on:
            continue
        acc = (c[i - w] - 2 * c[i] + c[i + w]) / (w / rate) ** 2
        up = 1 + acc[1] / 9.81
        if up < 0.5:
            continue
        at = c[i, [0, 2]] - (c[i, 1] - floor) * acc[[0, 2]] / (9.81 + acc[1])
        points = []
        for s in on:
            heel, toe = r['heel'][s][i, [0, 2]], r['toe'][s][i, [0, 2]]
            ahead = people.unit(toe - heel)
            aside = np.array([ahead[1], -ahead[0]]) * 0.05
            points += [heel - aside, heel + aside, toe + 0.07 * ahead - aside, toe + 0.07 * ahead + aside]
        out.append((i / rate, outside(at, hull(points)), up))
    return np.array(out)


def table(name, rows):
    if not rows:
        return
    far = np.array([q[:, 1].max() for q in rows]) * 100
    share = np.array([(q[:, 1] > 0.05).mean() for q in rows]) * 100
    print(f'{name}: {len(rows)} takes, furthest outside, cm: median {np.median(far):.1f}, 90 % {np.percentile(far, 90):.1f}, most {far.max():.1f}; time over 5 cm: median {np.median(share):.1f} %, 90 % {np.percentile(share, 90):.1f} %')


if __name__ == '__main__':
    kinds = {}
    for kind, name, t0, t1 in PIECES:
        if kind in ('start', 'stop', 'halt', 'crouch'):
            r = people.bvh(name)
            q = read(r, S.on_floor(r, 0.06, 2.0 if kind == 'halt' else 1.2))
            kinds.setdefault(kind, []).append(q[(q[:, 0] > t0) & (q[:, 0] < t1)])
    for k, v in kinds.items():
        table(k, v)
    rows = []
    for r in people.van_criekinge():
        if r['still']:
            continue
        n, down = len(r['pelvis']), [np.zeros(len(r['pelvis']), bool) for _ in range(2)]
        for s in range(2):
            for a in r['strikes'][s]:
                b = next((t for t in r['offs'][s] if t > a), None)
                if b:
                    down[s][int(a * r['rate']):int(b * r['rate'])] = True
        # only between the first and the last landing of both feet are the contacts known
        t = sorted(x for s in range(2) for x in r['strikes'][s])
        q = read(r, down)
        if len(t) > 2 and len(q):
            q = q[(q[:, 0] > t[1]) & (q[:, 0] < t[-1])]
            if len(q) > 20:
                rows.append(q)
        if len(rows) >= 120:
            break
    table('walk', rows)
