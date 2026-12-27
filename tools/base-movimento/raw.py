"""Do real people keep the rules of src/motion/rules.ts?  python -I -B raw.py  ->  out/base-movimento/raw.json and a table

The same sums as `judge`, on the joints of the recordings, 60 poses a second: once as the markers were tracked and once
after the low-pass that everything learned goes through (10 Hz; 8 for the archive of Carnegie Mellon). A rule that real
people break says that its limit is wrong; one they break only before the filter says that the markers tremble.
"""
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)  # python -I leaves it out
import people
from learn import RUNS
from pieces import PIECES

FASTEST = {'walk': dict(hip=261, knee=432, ankle=354, shoulder=152, elbow=180), 'run': dict(hip=667, knee=816, ankle=960, shoulder=593, elbow=498)}
PARTS = ('hip', 'knee', 'ankle', 'shoulder', 'elbow', 'wrist')
SMOOTH = people.smooth


def at60(rec):
    n = len(rec['pelvis'])
    t = np.arange(0, (n - 1) / rec['rate'], 1 / 60) * rec['rate']
    def cut(v):
        flat = v.reshape(n, -1)
        return np.stack([np.interp(t, np.arange(n), flat[:, k]) for k in range(flat.shape[1])], -1).reshape(len(t), *v.shape[1:])
    return {**{k: np.stack([cut(rec[k][s]) for s in range(2)]) for k in (*PARTS, 'heel', 'toe')}, **{k: cut(rec[k]) for k in ('pelvis', 'R_pelvis', 'R_chest')}}


def judge(rec, like, t0=0.0, t1=1e9):
    r, unit = at60(rec), people.unit
    a, b = max(3, int(t0 * 60)), min(len(r['pelvis']), int(t1 * 60))
    if b - a < 12:
        return None
    third = lambda p: np.linalg.norm(p[3:] - 3 * p[2:-1] + 3 * p[1:-2] - p[:-3], axis=-1)[a - 3:b - 3] * 3600 / 9.81
    out = {'jolt g': max([third(r['pelvis']).max()] + [third(r[k][s]).max() for k in PARTS for s in range(2)])}
    into = lambda R, v: unit(np.einsum('fji,fj->fi', R, v))
    between = lambda u, v: np.degrees(np.arccos(np.clip((unit(u) * unit(v)).sum(-1), -1, 1)))
    speed, trembles, slide = 0, 0, []
    for s in range(2):
        hip, knee, ankle, shoulder, elbow, wrist = (r[k][s] for k in PARTS)
        ball = {'hip': into(r['R_pelvis'], knee - hip), 'shoulder': into(r['R_chest'], elbow - shoulder)}
        hinge = {'knee': between(knee - hip, ankle - knee), 'ankle': between(ankle - knee, r['toe'][s] - r['heel'][s]), 'elbow': between(elbow - shoulder, wrist - elbow)}
        for name, v in {**ball, **hinge}.items():
            step = np.degrees(np.diff(v, axis=0)) if v.ndim > 1 else np.diff(v)[:, None]
            size = np.linalg.norm(step, axis=1)
            if like:
                speed = max(speed, size[a - 1:b - 1].max() * 60 / FASTEST[like][name])
            v0, v1, v2 = step[2:], step[1:-1], step[:-2]
            bad = (np.minimum(np.minimum(size[2:], size[1:-1]), size[:-2]) > 1) & ((v0 * v1).sum(1) < 0) & ((v1 * v2).sum(1) < 0)
            trembles += int(bad[a - 3:b - 3].sum())
        # the heel while it is down: how far it goes from where it came to rest
        heel = r['heel'][s]
        v = np.linalg.norm(np.gradient(heel, axis=0), axis=1) * 60
        down = (heel[:, 1] < np.percentile(heel[a:b, 1], 5) + 0.02) & (v < 0.25)
        edge = np.flatnonzero(np.diff(np.r_[0, down[a:b], 0].astype(int)))
        for i, j in zip(edge[::2], edge[1::2]):
            if j - i > 8:
                q = heel[a + i + 1:a + j - 1][:, [0, 2]]
                slide.append(np.linalg.norm(q - q[0], axis=1).max() * 1000)
    out.update({'trembles a second': trembles / ((b - a) / 60), 'slide mm': max(slide) if slide else np.nan})
    if like:
        out['speed x'] = speed
    return out


def cycle(rec):
    """One stride against the next at the same moment of it, as `seam` does: place, speed and angle of the worst joint."""
    rate, unit, worst = rec['rate'], people.unit, []
    at = lambda v, t: np.array([np.interp(t * rate, np.arange(len(v)), v[:, k]) for k in range(v.shape[1])])
    def places(t):
        p = at(rec['pelvis'], t)
        return np.array([[0, p[1], 0]] + [at(rec[k][s], t) - p for k in PARTS for s in range(2)])
    def angles(t):
        out = []
        for s in range(2):
            hip, knee, ankle, shoulder, elbow, wrist, heel, toe = (at(rec[k][s], t) for k in (*PARTS, 'heel', 'toe'))
            i = min(len(rec['pelvis']) - 1, int(round(t * rate)))
            out += [rec['R_pelvis'][i].T @ unit(knee - hip), rec['R_chest'][i].T @ unit(elbow - shoulder)]
            out += [np.array([np.cos(a), np.sin(a)]) for a in (np.arccos(np.clip(unit(u) @ unit(v), -1, 1)) for u, v in ((knee - hip, ankle - knee), (ankle - knee, toe - heel), (elbow - shoulder, wrist - elbow)))]
        return out
    end = (len(rec['pelvis']) - 2) / rate
    for s in range(2):
        for t0, t1 in zip(rec['strikes'][s], rec['strikes'][s][1:]):
            if not 0.6 < t1 - t0 < 1.8 or t1 + 0.125 > end:
                continue
            a, tries = places(t0 + 1 / 12), [t1 + 1 / 12 + d for d in np.arange(-0.025, 0.0251, 0.0025)]
            t = min(tries, key=lambda x: ((places(x) - a) ** 2).sum())
            speed = lambda x: (places(x + 1 / 120) - places(x - 1 / 120)) * 60
            angle = max(np.degrees(np.arccos(np.clip(u @ v, -1, 1))) for u, v in zip(angles(t0 + 1 / 12), angles(t)))
            worst.append({'place mm': np.linalg.norm(places(t) - a, axis=1).max() * 1000, 'speed m/s': np.linalg.norm(speed(t) - speed(t0 + 1 / 12), axis=1).max(), 'angle deg': angle})
    return worst


def gather():
    rows = {}
    add = lambda what, who, q: q and rows.setdefault(what, {}).setdefault(who, []).append(q)
    for r in people.van_criekinge():
        if not r['still'] and r['strikes'][0] and r['strikes'][1]:
            t = sorted(r['strikes'][0] + r['strikes'][1])
            add('walk', r['who'], judge(r, 'walk', t[0], t[-1]))
            for q in cycle(r):
                add('one stride into the next', r['who'], q)
    for n in RUNS:
        add('run', n.split('_')[0], judge(people.bvh(n), 'run'))
    like = {'start': 'walk', 'stop': 'walk', 'halt': 'run'}
    for kind, n, t0, t1 in PIECES:
        add({'start': 'first step', 'stop': 'stop from a walk', 'halt': 'stop from a run'}.get(kind, kind), n.split('_')[0], judge(people.bvh(n), like.get(kind), t0, t1))
    return rows


if __name__ == '__main__':
    out = {}
    for how in ('as tracked', 'filtered'):
        # the readers smooth as they read
        people.smooth = SMOOTH if how == 'filtered' else lambda a, rate, cut=8.0: a
        for what, who in gather().items():
            cell = out.setdefault(what, {'people': len(who)}).setdefault(how, {})
            for k in ('jolt g', 'speed x', 'trembles a second', 'slide mm', 'place mm', 'speed m/s', 'angle deg'):
                v = [np.nanmedian([q[k] for q in rows]) for rows in who.values() if all(k in q for q in rows)]
                if v:
                    cell[k] = [round(float(x), 2) for x in np.nanpercentile(v, [50, 95, 100, 5])]
    os.makedirs(f'{HERE}/../../out/base-movimento', exist_ok=True)
    json.dump(out, open(f'{HERE}/../../out/base-movimento/raw.json', 'w'), indent=1)
    for what, cell in out.items():
        for how in ('as tracked', 'filtered'):
            print(f"{what:24s} {cell['people']:3d} people {how:10s}", ' '.join(f'{k} {v[0]}/{v[1]}/{v[2]}' for k, v in cell[how].items()))
