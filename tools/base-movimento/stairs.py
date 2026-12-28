"""Stairs from people: python -I -B stairs.py  ->  src/motion/real/data/stairs.json

The recordings (Lencioni et al. 2019) have a staircase of two steps, so nobody takes a steady stride on it. But while one
foot stands on the first step, the other goes from the floor to the second, or back: that is one whole step of a longer
flight, two risers for the foot and one for the body. A cycle is that step and its mirror image, made to meet.
"""
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves it out
import people
import strides as S
from learn import EVEN, H, MARKERS, ODD, fourier, pack, quiet, spread

HERE = os.path.dirname(os.path.abspath(__file__))
HALF = S.N // 2


def moments(r, s):
    """Seconds at which the other foot leaves, the other foot lands two steps on, and this foot leaves."""
    rate, o = r['rate'], 1 - s
    pace = lambda p: np.linalg.norm(np.gradient(p, axis=0), axis=1) * rate
    toe, own, heel = r['toe'][o], r['toe'][s], r['heel'][o]
    high = int(np.argmax(toe[:, 1])) if r['task'] == 'StepUp' else int(np.argmax(heel[:, 1]))
    still = pace(toe) < 0.3
    before = np.flatnonzero(still[:high])
    level = np.median(toe[-20:, 1])
    after = np.flatnonzero((np.abs(toe[high:, 1] - level) < 0.02) & (toe[high:, 1] - level < 0.012) & (pace(toe)[high:] < 0.6))
    if not len(before) or not len(after):
        return None
    # it rests again on the landing: what counts is the last moment at the height of its own step
    land = high + after[0]
    stood = np.median(own[int(0.35 * land):int(0.7 * land), 1])
    rest = np.flatnonzero((pace(own)[len(own) // 4:] < 0.3) & (np.abs(own[len(own) // 4:, 1] - stood) < 0.03))
    if not len(rest):
        return None
    return before[-1] / rate, land / rate, (len(own) // 4 + rest[-1]) / rate


def step(r, zero):
    s = 0 if r['foot'][0] == 'L' else 1
    g, o, rate = 1 - 2 * s, 1 - s, r['rate']
    when = moments(r, s)
    if when is None:
        return None
    off, land, leave = when
    if not (0.02 < off < 0.4 * land and 0.4 < land < 1.6 and land < leave < 1.75 * land):
        return None
    a, L = S.angles(r, zero), S.leg_length(r)
    cut = lambda v, t0=0.0, t1=land, n=HALF + 1: S.resample(v, t0 * rate, t1 * rate, n)
    flat = cut(r['ankle'][s], 0.25 * leave, 0.55 * leave, 7).mean(0)
    there = r['ankle'][o][int(min(land + 0.15, (len(r['pelvis']) - 2) / rate) * rate)]
    riser, tread = there[1] - flat[1], there[2] - flat[2]
    p, u = cut(r['pelvis']), np.linspace(0, 1, HALF + 1)
    c = {'height': (p[:, 1] - flat[1] - riser * u) / L, 'aside': g * (p[:, 0] - flat[0]) / L, 'ahead': (p[:, 2] - p[0, 2] - (p[-1, 2] - p[0, 2]) * u) / L}
    c.update({k: cut(a[k]) for k in ('tilt', 'flex', 'look')})
    c.update({k: g * cut(np.unwrap(a[k])) for k in ('list', 'turn', 'side', 'twist', 'roll', 'face')})
    whole = []
    for k in S.BODY[:-4]:
        v = c[k]
        if k in EVEN:
            v = v - (v[-1] - v[0]) * (u - 0.5)
            whole.append(np.r_[v[:-1], v[:-1]])
        else:
            v = v - (v[-1] + v[0]) / 2
            whole.append(np.r_[v[:-1], -v[:-1]])
    for k in range(4):
        x, y = cut(a['arms'][s][k]), cut(a['arms'][o][k])
        mid, end = (y[0] - x[-1]) / 2, (x[0] - y[-1]) / 2
        whole.append(np.r_[(x + mid * u - end * (1 - u))[:-1], (y - mid * (1 - u) + end * u)[:-1]])

    def pitch(q, t0, t1):
        sole = r['toe'][q] - r['heel'][q]
        v = np.arctan2(sole[:, 1], np.hypot(sole[:, 0], sole[:, 2]) * np.sign(sole[:, 2]))
        v = np.where(v > 2, v - 2 * np.pi, v)
        return v - cut(v, t0, t1, 7).mean()
    lean = lambda b, e: np.arctan2(e[:, 2] - b[:, 2], b[:, 1] - e[:, 1])
    thigh, shin = lean(r['hip'][o], r['knee'][o]), lean(r['knee'][o], r['ankle'][o])
    w = cut(r['ankle'][o], off, land, S.M)
    rest = (land + 0.12, min(land + 0.35, (len(r['pelvis']) - 2) / rate))
    foot = np.stack([cut(pitch(s, 0.3 * leave, 0.5 * leave), 0, leave, S.M), cut(pitch(o, *rest), off, land, S.M), cut(thigh, off, land, S.M), cut(thigh - shin, off, land, S.M),
                     -g * (w[:, 0] - w[0, 0] - (w[-1, 0] - w[0, 0]) * np.linspace(0, 1, S.M)) / L])
    sole = r['toe'][s] - r['heel'][s]
    out = g * np.arctan2(*cut(sole, 0.3 * leave, 0.5 * leave, 5).mean(0)[[0, 2]])
    speed = (p[-1, 2] - p[0, 2]) / land
    return {'who': r['who'], 'age': r['age'], 'L': L, 'body': np.stack(whole), 'foot': foot, 'riser': riser, 'tread': tread, 'seconds': land,
            'speed': speed / np.sqrt(S.G * L), 'scale': np.array([2 * land * np.sqrt(S.G / L), leave / (2 * land), g * (flat[0] - there[0]) / 2 / L, out, tread / L])}


def learned():
    zero = S.zero_of([r for r in people.lencioni(('Walking',)) if r and r['age'] < 40])
    rows = {'StepUp': [], 'StepDown': []}
    seen = {'StepUp': 0, 'StepDown': 0}
    for r in people.lencioni(('StepUp', 'StepDown')):
        if r is None:
            continue
        seen[r['task']] += 1
        q = step(r, zero)
        if q:
            rows[r['task']].append(q)
    return rows, seen


if __name__ == '__main__':
    rows, seen = learned()
    out = {}
    for task, name in (('StepUp', 'up'), ('StepDown', 'down')):
        who = {}
        for r in rows[task]:
            who.setdefault(r['who'], []).append(r)
        x = np.stack([np.mean([pack(r) for r in q], 0) for q in who.values()])
        mean = x.mean(0)
        for k, v in MARKERS['walk'].items():
            mean[S.BODY.index(k) * (2 * H + 1)] += np.radians(v)
        # people swing their arms at slightly different moments, so the mean of their curves swings less than any of them:
        # it gets the range of the middle person back
        for k in (S.BODY.index('armFlex'), S.BODY.index('elbow')):
            at = slice(k * (2 * H + 1) + 1, (k + 1) * (2 * H + 1))
            wave = lambda c: np.ptp(np.real(np.exp(-2j * np.pi * np.outer(np.arange(60) / 60, np.arange(1, H + 1))).conj() @ (c[:H] - 1j * c[H:])))
            mean[at] *= np.median([wave(v[at]) for v in x]) / wave(mean[at])
            print(name, S.BODY[k], 'range of the middle person, degrees', np.degrees(wave(mean[at])).round(1))
        pcs, share = spread(quiet(x - x.mean(0)), list(who), 4)
        one = lambda k: np.array([np.median([r[k] for r in q]) for q in who.values()])
        for k, unit in (('riser', 100), ('tread', 100), ('seconds', 1), ('age', 1)):
            v = one(k) * unit
            print(name, k, v.mean().round(2), '+-', v.std(ddof=1).round(2), 'from', v.min().round(2), 'to', v.max().round(2))
        age = np.corrcoef(one('age'), one('seconds'))[0, 1]
        print(name, len(who), 'people', len(rows[task]), 'of', seen[task], 'recordings; four ways to differ hold', share.sum().round(2), 'scale', x[:, -5:].mean(0).round(3), 'age and seconds r', age.round(2))
        out[name] = {'steer': [mean.round(5).tolist(), [0.0] * len(mean)], 'people': pcs.round(5).tolist(), 'speeds': [0.1, 0.43], 'riser': round(float(one('riser').mean()), 3)}
    json.dump(out, open(f'{HERE}/../../src/motion/real/data/stairs.json', 'w'), separators=(',', ':'))
