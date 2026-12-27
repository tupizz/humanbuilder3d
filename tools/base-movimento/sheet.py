"""The sheet of every movement, from the recordings: python -I -B sheet.py  ->  out/base-movimento/sheet.json and Markdown tables

One value for each person (the median of their strides), then the mean and the standard deviation over people. With one or
two people there is no deviation: their own values stand there.
"""
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)  # python -I leaves it out
import people
import stairs
import strides as S
from pieces import PIECES
from rules import runs, speeds_walked, STANDING, straight, walks

GAIT = [('speed, m/s', 2), ('cadence, steps a minute', 0), ('step, m', 2), ('foot on the floor, % of the stride', 0), ('trunk ahead, degrees', 1), ('hips turn, degrees', 1), ('shoulders turn, degrees', 1),
        ('shoulders against hips, degrees', 1), ('elbow after shoulder, ms', 0), ('hand after shoulder, ms', 0)]
DONE = [('seconds', 2), ('fastest, m/s', 2), ('steps', 0), ('step, m', 2), ('trunk ahead at most, degrees', 0), ('hips turn, degrees', 0), ('shoulders against hips, degrees', 0), ('knee at most, degrees', 0)]

STAIRS = [('riser, m', 2), ('tread, m', 2), ('a step, seconds', 2), ('cadence, steps a minute', 0), ('foot on the floor, % of the stride', 0), ('trunk ahead, degrees', 1), ('hips turn, degrees', 1),
          ('chest against hips, degrees', 1), ('knee of the swinging leg at most, degrees', 0)]


def stair(r):
    curve = lambda k: np.degrees(r['body'][S.BODY.index(k)])
    return {'riser, m': abs(r['riser']), 'tread, m': r['tread'], 'a step, seconds': r['seconds'], 'cadence, steps a minute': 60 / r['seconds'], 'foot on the floor, % of the stride': 100 * r['scale'][1],
            'trunk ahead, degrees': float((curve('tilt') + curve('flex')).mean()), 'hips turn, degrees': float(np.ptp(curve('turn'))), 'chest against hips, degrees': float(np.ptp(curve('twist'))),
            'knee of the swinging leg at most, degrees': float(np.degrees(r['foot'][3]).max())}


def gait(r):
    deg = lambda k: float(np.degrees(r[k])) if k in r else None
    # an arm that hardly swings, or not in a wave, has no delay to read
    waves = lambda k, m: r.get(f'{k}Fit', 0) > 0.7 and r['shoulderRange'] > np.radians(8) and abs(r[m]) < 200
    return {'speed, m/s': r['speed'], 'cadence, steps a minute': 120 / r['period'], 'step, m': r['speed'] * r['period'] / 2, 'foot on the floor, % of the stride': 100 * r['floor'] / r['period'],
            'trunk ahead, degrees': deg('lean'), 'hips turn, degrees': deg('hips'), 'shoulders turn, degrees': deg('shoulders'), 'shoulders against hips, degrees': deg('shoulderTwist'),
            'elbow after shoulder, ms': r['elbow'] if waves('elbow', 'elbow') else None, 'hand after shoulder, ms': r['hand'] if 'hand' in r and waves('hand', 'hand') else None}


def piece(kind, n, t0, t1, zero):
    r = people.bvh(n)
    if kind in ('start', 'stop', 'halt'):
        r = straight(r)
    rate, a = r['rate'], S.angles(r, zero)
    c = slice(int(t0 * rate), min(len(r['pelvis']), int(t1 * rate)))
    yaw = lambda R: np.unwrap(np.arctan2(R[:, 0, 2], R[:, 2, 2]))[c]
    line = r['shoulder'][0] - r['shoulder'][1]
    shoulders = np.unwrap(np.arctan2(-line[:, 2], line[:, 0]))[c]
    trunk = np.arctan2(np.hypot(r['R_chest'][:, 0, 1], r['R_chest'][:, 2, 1]), r['R_chest'][:, 1, 1])[c]
    v = np.linalg.norm(np.gradient(people.smooth(r['pelvis'], rate, 3), axis=0)[:, [0, 2]], axis=1)[c] * rate
    steps = []
    for s in range(2):
        heel, now = r['heel'][s][c], np.linalg.norm(np.gradient(r['heel'][s], axis=0), axis=1)[c] * rate
        down = np.flatnonzero(np.diff(np.r_[1, now < 0.3, 1].astype(int)) == 1)
        steps += [(int(i), heel[min(i, len(heel) - 1)][[0, 2]], s) for i in down if 0 < i < len(heel)]
    steps.sort(key=lambda q: q[0])
    long = [np.linalg.norm(b[1] - a[1]) for a, b in zip(steps, steps[1:]) if a[2] != b[2]]
    bend = [np.degrees(np.arccos(np.clip((people.unit(r['knee'][s] - r['hip'][s]) * people.unit(r['ankle'][s] - r['knee'][s])).sum(-1), -1, 1)))[c].max() for s in range(2)]
    deg = lambda x: float(np.degrees(x))
    walked = kind in ('start', 'stop', 'halt')
    return {'seconds': (c.stop - c.start) / rate, 'fastest, m/s': float(v.max()) if walked else None, 'steps': len(steps) if walked else None, 'step, m': float(np.median(long)) if walked and long else None,
            'trunk ahead at most, degrees': deg(trunk.max()), 'hips turn, degrees': deg(np.ptp(yaw(r['R_pelvis']))), 'shoulders against hips, degrees': deg(np.ptp(shoulders - yaw(r['R_pelvis']))), 'knee at most, degrees': max(bend)}


def cell(rows, name, digits):
    who = {}
    for w, r in rows:
        if r.get(name) is not None:
            who.setdefault(w, []).append(r[name])
    v = [float(np.median(q)) for q in who.values()]
    if not v:
        return None
    return {'people': len(v), 'mean': round(float(np.mean(v)), digits), **({'sd': round(float(np.std(v, ddof=1)), digits)} if len(v) > 2 else {'each': [round(x, digits) for x in v]})}


def table(columns, names):
    show = lambda c, d: '-' if c is None else (f"{c['mean']:.{d}f} ± {c['sd']:.{d}f}" if 'sd' in c else ' and '.join(f'{x:.{d}f}' for x in c['each'])) + f" ({c['people']})"
    print('| | ' + ' | '.join(columns) + ' |\n| --- |' + ' --- |' * len(columns))
    for name, d in names:
        print(f'| {name} | ' + ' | '.join(show(cell(rows, name, d), d) for rows in columns.values()) + ' |')
    print()
    return {c: {name: cell(rows, name, d) for name, d in names} for c, rows in columns.items()}


if __name__ == '__main__':
    zero = S.zero_of([people.bvh(n) for n in STANDING])
    pick = lambda rows, lo, hi: [(r['who'], gait(r)) for r in rows if lo <= r['speed'] < hi]
    walk, other, run = walks(), speeds_walked(), runs(zero)
    out = table({'Walk, slow, under 1.0 m/s': pick(walk, 0.4, 1.0), 'Walk, 1.0 to 1.5 m/s': pick(walk, 1.0, 1.5), 'Walk, brisk, over 1.5 m/s': pick(walk, 1.5, 2.6), 'Walk of the other laboratory, 0.8 to 1.6 m/s': pick(other, 0.8, 1.6), 'Run, 2.2 to 6 m/s': pick(run, 2.2, 6)}, GAIT)
    names = {'start': 'First steps', 'stop': 'Stop from a walk', 'halt': 'Stop from a run', 'crouch': 'Crouch and up', 'lift': 'Box from the floor', 'pick': 'Something light, one arm'}
    done = {}
    for kind, n, t0, t1 in PIECES:
        done.setdefault(names[kind], []).append((n.split('_')[0], piece(kind, n, t0, t1, zero)))
    out.update(table(done, DONE))
    climbed, _ = stairs.learned()
    out.update(table({name: [(r['who'], stair(r)) for r in climbed[task]] for task, name in (('StepUp', 'Stairs up'), ('StepDown', 'Stairs down'))}, STAIRS))
    json.dump(out, open(f'{HERE}/../../out/base-movimento/sheet.json', 'w'), indent=1)
