"""Do recorded people keep inside the published bands of the leg?  python -I -B bands.py ours.json out.json

`ours.json` has the published bands and our own strides; the band of the recorded people goes to out.json, and that of walk and run,
which src/motion/joints.test.ts holds the page to, to data/band-walk.json and data/band-run.json.

Hip, knee and ankle of every person in the recordings the page was learned from, read as `legAngles` in src/motion/analyse.ts
reads ours, against the mean and two standard deviations of the published study at that person's own speed.
"""
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves it out
import learn
import people
import stairs
import strides as S

JOINTS, P = ('thigh', 'knee', 'ankle'), 41
# two licences, two files
SOURCES = {
    'walk': 'Van Criekinge et al. and Lencioni et al., CC0; reduced to a mean and a spread by tools/base-movimento/bands.py',
    'run': 'The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217. '
           'Reduced to a mean and a spread by tools/base-movimento/bands.py',
}


def legs(r, s):
    """thigh from the vertical, bend of the knee, and shin against sole, degrees, side `s`; the sole is not yet set to zero."""
    lean = lambda a, b: np.arctan2(b[:, 2] - a[:, 2], a[:, 1] - b[:, 1])
    thigh, shin = lean(r['hip'][s], r['knee'][s]), lean(r['knee'][s], r['ankle'][s])
    sole = r['toe'][s] - r['heel'][s]
    pitch = np.arctan2(sole[:, 1], sole[:, 2])
    pitch = np.where(pitch > 2, pitch - 2 * np.pi, pitch)
    return np.degrees(thigh), np.degrees(thigh - shin), np.degrees(shin), np.degrees(pitch)


def level(r):
    """(speed, seconds, 3 x 41) of every whole stride."""
    rate = r['rate']
    for s in range(2):
        thigh, knee, shin, pitch = legs(r, s)
        for t0, t1 in zip(r['strikes'][s][:-1], r['strikes'][s][1:]):
            off = [t for t in r['offs'][s] if t0 < t < t1]
            if len(off) != 1 or not 0.4 < t1 - t0 < 2.2 or t1 * rate > len(thigh) - 1:
                continue
            io = off[0]
            cut = lambda v: S.resample(v, t0 * rate, t1 * rate, P)
            flat = S.resample(pitch, (t0 + 0.3 * (io - t0)) * rate, (t0 + 0.5 * (io - t0)) * rate, 5).mean()
            p = r['pelvis']
            a, b = (np.array([np.interp(t * rate, np.arange(len(p)), p[:, k]) for k in (0, 2)]) for t in (t0, t1))
            yield np.hypot(*(b - a)) / (t1 - t0), t1 - t0, np.stack([cut(thigh), cut(knee), cut(pitch - flat - shin)])


def flight(r):
    """One stride of a flight: the standing foot's step, then the same step of the foot that goes two risers."""
    s, rate = 0 if r['foot'][0] == 'L' else 1, r['rate']
    when = stairs.moments(r, s)
    if when is None:
        return None
    off, land, leave = when
    if not (0.02 < off < 0.4 * land and 0.4 < land < 1.6 and land < leave < 1.75 * land):
        return None
    out, half = [], P // 2
    end = (len(r['pelvis']) - 2) / rate
    for q, rest in ((s, (0.3 * leave, 0.5 * leave)), (1 - s, (land + 0.12, min(land + 0.35, end)))):
        thigh, knee, shin, pitch = legs(r, q)
        cut = lambda v, n: S.resample(v, 0, land * rate, n)
        flat = S.resample(pitch, rest[0] * rate, rest[1] * rate, 7).mean()
        out.append(np.stack([cut(v, half + 1) for v in (thigh, knee, pitch - flat - shin)]))
    a = r['ankle']
    flat = S.resample(a[s], 0.25 * leave * rate, 0.55 * leave * rate, 7).mean(0)
    there = a[1 - s][int(min(land + 0.15, end) * rate)]
    return abs(there[1] - flat[1]), 2 * land, np.concatenate([out[0][:, :-1], out[1]], 1)


def gathered():
    rows = []
    add = lambda kind, r, q: rows.append({'kind': kind, 'who': r['who'], 'age': r.get('age', 30), 'at': q[0], 'x': q[2]})
    for r in people.van_criekinge():
        if not r['still']:
            for q in level(r):
                add('walk', r, q)
    for r in people.lencioni():
        if r is None:
            continue
        if r['task'] == 'Walking':
            n, s = len(r['pelvis']) / r['rate'], 0 if r['foot'][0] == 'L' else 1
            off = [t for t in S.contacts(r)['offs'][s] if 0.5 * n < t < 0.75 * n]
            r['strikes'], r['offs'] = [[], []], [[], []]
            r['strikes'][s], r['offs'][s] = [0, n - 1.01 / r['rate']], off[:1]
            for q in level(r):
                add('walk', r, q)
        else:
            q = flight(r)
            if q:
                add('up' if r['task'] == 'StepUp' else 'down', r, q)
    for n in learn.RUNS:
        r = people.bvh(n)
        r.update(S.contacts(r, 0.05, 2.0))
        d = np.gradient(people.smooth(r['pelvis'], r['rate'], 2), axis=0)[:, [0, 2]] * r['rate']
        r = people.turn(r, np.median(np.unwrap(np.arctan2(d[:, 0], d[:, 1]))[np.hypot(*d.T) > 1]))
        for q in level(r):
            if q[0] > 2.2:
                add('run', r, q)
    return rows


def person(rows, step):
    """One curve per person and band of speed."""
    cells = {}
    for r in rows:
        cells.setdefault((r['who'], round(r['at'] / step)), []).append(r)
    return [{'who': c[0]['who'], 'age': c[0]['age'], 'at': np.mean([r['at'] for r in c]), 'x': np.mean([r['x'] for r in c], 0)} for c in cells.values()]


def share(x, band):
    return [float(np.mean([abs(v - m) <= 2 * max(2, s) for v, m, s in zip(x[i], band[j], band[j + 'Sd'])])) for i, j in enumerate(JOINTS)]


if __name__ == '__main__':
    ours = json.load(open(sys.argv[1]))
    bands = ours['bands']
    rows = gathered()
    out = {}
    near = {'walk': 0.18, 'run': 0.45}
    for key in dict.fromkeys(k.rsplit(' ', 1)[0] for k in ours['ours']):
        kind, at = key.split()
        some = person([r for r in rows if r['kind'] == kind], 0.06 if kind == 'walk' else 0.25 if kind == 'run' else 1)
        if kind in near:
            some = [r for r in some if abs(r['at'] - float(at)) < near[kind]]
            for r in some:
                have = [k for k in bands if k.startswith(kind + ' ')]
                r['band'] = bands[min(have, key=lambda k: abs(float(k.split()[1]) - r['at']))]
        else:
            for r in some:
                r['band'] = bands[key]
        shares = np.array([share(r['x'], r['band']) for r in some])
        n = len({r['who'] for r in some})
        x = np.stack([r['x'] for r in some])
        out[key] = {'people': n, 'mean': x.mean(0).tolist(), 'sd': x.std(0, ddof=1).tolist()}
        print(f'{key}: {n} people, {len(some)} curves, at {np.mean([r["at"] for r in some]):.2f}')
        for i, j in enumerate(JOINTS):
            gap = x.mean(0)[i] - np.array(some[0]['band'][j])
            print(f'  {j}: inside, share of the stride: 10 % {np.percentile(shares[:, i], 10):.2f} middle {np.median(shares[:, i]):.2f}; people at 0.9 or more {np.mean(shares[:, i] >= 0.9):.0%}; '
                  f'mean of the recorded less the published {gap.mean():+.1f}, most {gap[np.abs(gap).argmax()]:+.1f} at {np.abs(gap).argmax() / 40:.2f}; ours '
                  + ', '.join(f'{share([c[k] for k in JOINTS], bands[key])[i]:.2f}' for w, c in ours['ours'].items() if w.startswith(key + ' ')))
        print('  all three at 0.9 or more:', f'{np.mean((shares >= 0.9).all(1)):.0%}')
    json.dump(out, open(sys.argv[2], 'w'))
    for kind, source in SOURCES.items():
        bands = {str(float(k.split()[1])): {'people': b['people']} | {j + end: np.round(b[of][i], 1).tolist() for end, of in (('', 'mean'), ('Sd', 'sd')) for i, j in enumerate(JOINTS)}
                 for k, b in out.items() if k.startswith(kind)}
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data', f'band-{kind}.json'), 'w') as f:
            json.dump({'source': source, 'bands': bands}, f, separators=(',', ':'))
