"""Many people to a mean, what steers it, and how people differ. python -I -B learn.py  ->  src/motion/real/data/gait.json and run.json

A row is one person at one speed: 16 body curves as Fourier terms, 5 foot curves sampled along stance and swing,
5 numbers of rhythm. A ridge regression on speed, age, build, sex and stature gives the mean; the main variations
of what is left between people are the draw that makes one person walk unlike the next.
"""
import json
import os
import re
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves it out
import people
import strides as S

H = 6
HERE = os.path.dirname(os.path.abspath(__file__))
OLD = ['1', 'speed', 'speed2', 'age', 'old', 'build', 'sex', 'stature', 'oldSpeed']
RUNS = ('09_01 09_02 09_03 09_04 09_05 09_06 09_07 09_09 09_11 16_35 16_36 16_45 16_46 16_55 16_56 35_17 35_18 35_19 35_20 35_21 35_22 35_23 35_24 35_25 35_26 '
        '104_04 104_37 104_53 104_54 104_55 104_06 104_08 104_09 104_10 104_56 104_57 113_07 127_03 127_04 127_06 02_03 78_06').split()
STANDING = '16_15 16_16 16_21 16_22 16_31 16_32 16_47 16_58 104_02 104_19 104_22 35_01 35_02 69_01 69_02 26_01 111_34 113_19 38_01 141_02 143_03 02_01'.split()


def fourier(body):
    f = np.fft.rfft(body, axis=-1)[:, :H + 1] / body.shape[-1]
    return np.concatenate([f.real[:, :1], 2 * f.real[:, 1:], -2 * f.imag[:, 1:]], 1)


def pack(row):
    return np.concatenate([fourier(row['body']).ravel(), row['foot'].ravel(), row['scale']])


def steer(speed, age, bmi, sex, stature):
    old = np.maximum(age - 55, 0) / 20
    v = speed - 0.43
    return np.stack([np.ones_like(v), v / 0.1, (v / 0.1) ** 2, (age - 45) / 20, old, np.clip((bmi - 24) / 5, -1.5, 4), sex - 0.5, (stature - 1.7) / 0.1, old * v / 0.1], -1)


def grouped(rows, step):
    """One row per person and band of speed, so that nobody counts twice."""
    cells = {}
    for r in rows:
        cells.setdefault((r['who'], round(r['speed'] / step)), []).append(r)
    return [{**c[0], 'speed': np.mean([r['speed'] for r in c]), 'x': np.mean([pack(r) for r in c], 0), 'n': len(c)} for c in cells.values()]


def walking():
    rows, near = [], {}
    recs = [r for r in people.van_criekinge()]
    zero = S.zero_of([r for r in recs if r['still'] and r['age'] < 40])
    for r in recs:
        if not r['still']:
            for q in S.strides(r, zero):
                rows.append({**q, 'age': r['age'], 'sex': r['sex'], 'bmi': r['mass'] / r['height'] ** 2, 'stature': r['height'], 'lab': 0})
    recs = [r for r in people.lencioni(('Walking',)) if r]
    zero = S.zero_of([r for r in recs if r['age'] < 40])
    for r in recs:
        n, s = len(r['pelvis']) / r['rate'], 0 if r['foot'][0] == 'L' else 1
        off = [t for t in S.contacts(r)['offs'][s] if 0.5 * n < t < 0.75 * n]
        r['strikes'], r['offs'] = [[], []], [[], []]
        r['strikes'][s], r['offs'][s] = [0, n - 1.01 / r['rate']], off[:1]
        for q in S.strides(r, zero):
            rows.append({**q, 'age': r['age'], 'sex': r['sex'], 'bmi': r['mass'] / r['height'] ** 2, 'stature': r['height'], 'lab': 1})
    own = [r for r in rows if r['lab'] == 0]
    return grouped(rows, 0.06), {**uneven(own), 'hand': hands(own)}, pace(own)


def uneven(rows):
    """What makes a walk uneven, both measured: the left unlike the right, and each stride unlike the one before."""
    sides = {}
    for r in rows:
        sides.setdefault(r['who'], ([], []))[r['side']].append(pack(r))
    both = {w: [np.stack(x) for x in v] for w, v in sides.items() if min(map(len, v)) >= 3}
    half = np.stack([(a.mean(0) - b.mean(0)) / 2 for a, b in both.values()])
    # a constant difference of angle between the sides is as much the markers as the person
    half = quiet(half)
    # the sign is chance: somebody else has it the other way round
    left, share = spread(np.concatenate([half, -half]), [f'{i}' for i in range(2 * len(half))], 5)
    print(len(both), 'people for left against right; kept', share.sum().round(2), 'step', (half[:, -1]).std().round(4), 'stance', half[:, -4].std().round(4))
    runs = [(x - x.mean(0)) * np.sqrt(len(x) / (len(x) - 1)) for v in both.values() for x in v]
    rest = np.concatenate(runs)
    change, share = spread(rest, [f'{i}' for i in range(len(rest))], 6)
    weight = np.linalg.pinv(change)
    # real strides in the order they were walked, as amounts of the six changes; nothing is drawn from a bell curve
    order = rest[:96] @ weight
    print(len(rest), 'strides for one against the next; kept', share.sum().round(2), 'step', rest[:, -1].std().round(4), 'time', rest[:, -5].std().round(4))
    return {'sides': left, 'changes': change, 'strides': np.clip(order, -2.5, 2.5)}


def running():
    zero = S.zero_of([people.bvh(n) for n in STANDING])
    rows = []
    for n in RUNS:
        r = people.bvh(n)
        r.update(S.contacts(r, 0.05, 2.0))
        d = np.gradient(people.smooth(r['pelvis'], r['rate'], 2), axis=0)[:, [0, 2]] * r['rate']
        r = people.turn(r, np.median(np.unwrap(np.arctan2(d[:, 0], d[:, 1]))[np.hypot(*d.T) > 1]))
        # some trials of one person read the sole upside down in mid-swing: no foot turns that far, nor so fast
        sound = lambda f: f.min() > np.radians(-135) and f.max() < np.radians(45) and abs(np.diff(f)).max() < np.radians(60)
        rows += [q for q in S.strides(r, zero) if q['scale'][1] < 0.45 and q['speed'] * np.sqrt(S.G * q['L']) > 2.2 and sound(q['foot'][1])]
    return grouped(rows, 0.12)


def hands(rows):
    """The hand against the forearm, forward and back, where the markers of the hand can be trusted: it swings by less than
    40 degrees and with the elbow. The mean is left out: it is where the markers sit."""
    who = {}
    for r in rows:
        if r['hand'] is None:
            continue
        h, e = r['hand'] - r['hand'].mean(), r['body'][S.BODY.index('elbow')]
        e = e - e.mean()
        best = max(np.corrcoef(np.roll(e, k), h)[0, 1] for k in range(-3, 4))
        if np.ptp(h) < np.radians(40) and best > 0.7:
            who.setdefault(r['who'], []).append((r['speed'], fourier(h[None])[0]))
    x = np.stack([np.mean([q[1] for q in v], 0) for v in who.values()])
    v = (np.array([np.mean([q[0] for q in v]) for v in who.values()]) - 0.43) / 0.1
    a = np.stack([np.ones_like(v), v], 1)
    b = np.linalg.solve(a.T @ a + np.diag([0, 2.0]), a.T @ x)
    t = np.arange(120) / 120
    size = lambda c: np.ptp(sum(c[k] * np.cos(2 * np.pi * k * t) + c[H + k] * np.sin(2 * np.pi * k * t) for k in range(1, H + 1)))
    gain = np.median([size(c) for c in x]) / size(x.mean(0))
    print(len(x), 'people for the hand; range', np.degrees(np.median([size(c) for c in x])).round(1), 'gain', gain.round(2))
    b[:, 0] = 0
    return b * gain * MADE['walk']['hand']


def pace(rows):
    """The speed people choose, metres a second: 1, age, over 55, build, sex, stature, scaled as in `steer`."""
    who = {}
    for r in rows:
        who.setdefault(r['who'], []).append(r)
    x = [(np.mean([q['speed'] * np.sqrt(S.G * q['L']) for q in v]), v[0]) for v in who.values()]
    a = steer(np.full(len(x), 0.43), *[np.array([q[k] for _, q in x], float) for k in ('age', 'bmi', 'sex', 'stature')])[:, [0, 3, 4, 5, 6, 7]]
    y = np.array([v for v, _ in x])
    b = np.linalg.solve(a.T @ a + np.diag([0, *[1.0] * 5]), a.T @ y)
    print('chosen speed', b.round(3), 'left over', (y - a @ b).std().round(3))
    return {'by': b, 'spread': float((y - a @ b).std())}


EVEN, ODD = ['height', 'ahead', 'tilt', 'flex', 'look'], ['aside', 'list', 'turn', 'side', 'twist', 'roll', 'face']


def lively(rows, a, b, pcs):
    """A mean of people who are not in step with each other moves less than any of them. How much more each curve has to
    swing for the people we make to have the ranges of the people measured."""
    t = np.arange(60) / 60
    wave = np.stack([np.cos(2 * np.pi * k * t) for k in range(1, H + 1)] + [np.sin(2 * np.pi * k * t) for k in range(1, H + 1)])
    y = np.stack([r['x'] for r in rows])
    mean = a @ b
    draw = np.clip((y - mean) @ np.linalg.pinv(pcs), -1.6, 1.6)
    made, out = mean + draw @ pcs, {}
    for i, name in enumerate(S.BODY):
        c = slice(i * (2 * H + 1) + 1, (i + 1) * (2 * H + 1))
        keep = np.array([(k % 2 == 0) if name in EVEN else (k % 2 == 1) if name in ODD else True for k in range(1, H + 1)] * 2)
        size = lambda q: np.median(np.ptp(q @ wave, axis=1))
        out[name] = float(np.clip(size(y[:, c]) / max(1e-9, size(made[:, c] * keep)), 1, 1.9))
    return out


def spread(x, who, keep):
    """Main variations between people of the residuals `x`."""
    names = sorted(set(who))
    mean = np.stack([x[[i for i, w in enumerate(who) if w == n]].mean(0) for n in names])
    mean -= mean.mean(0)
    size = np.maximum(mean.std(0), 1e-9)
    # every curve weighs the same, whatever its unit
    weight = np.ones(x.shape[1])
    b = len(S.BODY) * (2 * H + 1)
    for i in range(len(S.BODY)):
        c = slice(i * (2 * H + 1), (i + 1) * (2 * H + 1))
        weight[c] = 1 / np.sqrt((size[c] ** 2).sum())
    for i in range(len(S.FOOT)):
        c = slice(b + i * S.M, b + (i + 1) * S.M)
        weight[c] = 1 / np.sqrt((size[c] ** 2).sum())
    weight[b + len(S.FOOT) * S.M:] = 1 / size[b + len(S.FOOT) * S.M:]
    u, s, v = np.linalg.svd(mean * weight, full_matrices=False)
    share = s ** 2 / (s ** 2).sum()
    return (v[:keep] * s[:keep, None] / np.sqrt(len(names))) / weight, share[:keep]


def quiet(x):
    """Between people these mean values are mostly where the markers were put, not how somebody moves."""
    x = x.copy()
    for name, share in (('look', 0.2), ('flex', 0.3), ('armFlex', 0.6), ('elbow', 0.7), ('height', 0.6), ('face', 0), ('roll', 0.2), ('armRot', 0.4), ('tilt', 0.3), ('armAbd', 0.6), ('list', 0.3), ('turn', 0), ('side', 0.3), ('twist', 0.3)):
        x[:, S.BODY.index(name) * (2 * H + 1)] *= share
    return x


# Somebody standing with hanging arms reads 30 degrees at the elbow and -8 at the shoulder in both archives, because the
# markers sit on the skin; part of it is taken back. The pelvis is tipped 3 degrees, or a leg behind the body would need more
# than our hip gives, and the trunk gives them back. The other 2 of the trunk and the width of the arms are our own
# choice, by eye. Degrees.
MARKERS = {'walk': {'elbow': -10, 'armFlex': 2, 'armAbd': -2, 'tilt': 3, 'flex': -5}, 'run': {'elbow': -10, 'armFlex': 8}}


# What still comes out smaller or larger on our body than in the recordings, measured with one ruler (dump.ts, rules.py walk).
MADE = {'walk': {'turn': 1.18, 'twist': 1.25, 'roll': 0.55, 'look': 1.25, 'hand': 1.6}, 'run': {'turn': 1.13}}


def learn(rows, columns, lab, keep, ridge, markers, made):
    y = np.stack([r['x'] for r in rows])
    a = steer(*[np.array([r.get(k, d) for r in rows], float) for k, d in (('speed', 0), ('age', 45), ('bmi', 24), ('sex', 0.5), ('stature', 1.7))])[:, columns]
    if lab:
        a = np.concatenate([a, np.array([[r['lab']] for r in rows], float)], 1)
    count = {}
    for r in rows:
        count[r['who']] = count.get(r['who'], 0) + 1
    w = np.sqrt([1 / count[r['who']] for r in rows])[:, None]
    penalty = np.diag([0.0] + [ridge] * (a.shape[1] - 1))
    b = np.linalg.solve((a * w).T @ (a * w) + penalty, (a * w).T @ (y * w))
    rest = quiet(y - a @ b)
    for name, by in markers.items():
        b[0, S.BODY.index(name) * (2 * H + 1)] += np.radians(by)
    pcs, share = spread(rest, [r['who'] for r in rows], keep)
    total = ((y - (y * w ** 2).sum(0) / (w ** 2).sum()) * w).var(0)
    print(len(rows), 'rows', len(count), 'people; variations keep', share.round(2), share.sum().round(2))
    gain = {k: v * made.get(k, 1) for k, v in lively(rows, a, b, pcs).items()}
    print('swing more by', {k: round(v, 2) for k, v in gain.items()})
    for i, name in enumerate(S.BODY):
        c = slice(i * (2 * H + 1) + 1, (i + 1) * (2 * H + 1))
        b[:, c] *= gain[name]
        pcs[:, c] *= gain[name]
    return b[:len(columns)], pcs


if __name__ == '__main__':
    out = {'harmonics': H, 'samples': S.M, 'body': S.BODY, 'foot': S.FOOT, 'scale': S.SCALE}
    walks, wobble, chosen = walking()
    for name, rows, columns, lab, keep, ridge in (('walk', walks, list(range(9)), True, 10, 2.0), ('run', running(), [0, 1], False, 4, 0.5)):
        steering, pcs = learn(rows, columns, lab, keep, ridge, MARKERS[name], MADE[name])
        v = np.array([r['speed'] for r in rows])
        clean = lambda m: [[float(f'{x:.4g}') for x in row] for row in m]
        out[name] = {'steer': clean(steering), 'people': clean(pcs), 'speeds': [round(float(np.percentile(v, q)), 3) for q in (3, 97)]}
    out['walk'].update({k: [[float(f'{x:.3g}') for x in row] for row in v] for k, v in wobble.items()})
    out['walk']['pace'] = {'by': [round(float(x), 4) for x in chosen['by']], 'spread': round(chosen['spread'], 3)}
    # the run comes from the CMU library, whose terms are not those of the walk: no file holds both (data/LICENSE-CMU.txt)
    run = {'run': out.pop('run')}
    for file, what in (('gait', out), ('run', run)):
        text = json.dumps(what, separators=(',', ':'))
        open(f'{HERE}/../../src/motion/real/data/{file}.json', 'w').write(text)
        print(file, len(text) / 1000, 'kB')
