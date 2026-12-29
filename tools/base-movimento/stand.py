"""How people stand, seen from the side: python -I -B stand.py  ->  a table

138 adults of the walking archive hold still in one trial each, barefoot; the runners' archive has some who stand between
two things. Everything is measured from the middle between the ankles, ahead is positive, shares of the leg from hip to ankle.
Hip, knee and ankle are joint centres; the shoulder is the joint below its marker.
"""
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)  # python -I leaves it out
import people
import strides as S
from forward import mass
from learn import STANDING

SAY = ('hip', 'knee', 'shoulder', 'head', 'mass')


def stance(r):
    """The quietest second of a trial, or None when nobody stands on both feet in it."""
    rate, hips = r['rate'], r['pelvis']
    n = min(int(rate), len(hips) - 2)
    if n < rate * 0.3:
        return None
    pace = lambda a: np.linalg.norm(np.gradient(a, axis=0), axis=1) * rate
    fast = np.max([pace(hips), pace(r['shoulder'].mean(0)), pace(r['ankle'][0]), pace(r['ankle'][1])], 0)
    peak = np.array([fast[i:i + n].max() for i in range(0, len(fast) - n, 3)] or [fast.max()])
    i = int(np.argmin(peak)) * 3
    if peak.min() > 0.08:
        return None
    at = lambda a: a[..., i:i + n, :].mean(-2)
    hip, knee, ankle, toe, shoulder = (at(r[k]) for k in ('hip', 'knee', 'ankle', 'toe', 'shoulder'))
    # ahead is where the feet point, on the average of the two
    way = sum((t - a) * [1, 0, 1] / np.linalg.norm((t - a) * [1, 0, 1]) for t, a in zip(toe, ankle))
    way /= np.linalg.norm(way)
    leg = S.leg_length(r)
    if abs(ankle[0, 1] - ankle[1, 1]) > 0.03 or abs((ankle[0] - ankle[1]) @ way) > 0.12 or np.linalg.norm((ankle[0] - ankle[1]) * [1, 0, 1]) > 0.5:
        return None
    lean = lambda p, q: np.degrees(np.arctan2((p - q) @ way, p[1] - q[1]))
    c = {'hip': hip.mean(0), 'knee': knee.mean(0), 'shoulder': shoulder.mean(0), 'head': at(r['head']), 'mass': at(mass(r))}
    out = {k: float((v - ankle.mean(0)) @ way) / leg for k, v in c.items()}
    # bent is the shin leaning ahead of the thigh
    out['bend'] = float(np.mean([lean(knee[s], ankle[s]) - lean(hip[s], knee[s]) for s in range(2)]))
    out['trunk'] = float(lean(shoulder.mean(0), hip.mean(0)))
    out['leg'] = leg
    return out


def line(name, rows):
    q = lambda k, f=1: '{:7.1f} ({:6.1f},{:6.1f})'.format(*(np.percentile([r[k] * f for r in rows], p) for p in (50, 10, 90)))
    print(f'{name:22s}{len(rows):4d}' + ''.join(q(k, 100) for k in SAY) + q('bend') + q('trunk'))


if __name__ == '__main__':
    print(f"{'':22s}{'':4s}" + ''.join(f'{k + ", % of leg":>24s}' for k in SAY) + f"{'knee bent, deg':>24s}{'trunk ahead, deg':>24s}")
    rows = []
    # somebody who holds still does not show where the hip turns: the walking trials of the same person say it
    trials = {}
    for r in people.van_criekinge():
        trials.setdefault(r['who'], []).append(r)
    for own in trials.values():
        walks = [r for r in own if not r['still']]
        for r in own:
            if not r['still'] or not walks:
                continue
            place = [np.median([np.einsum('fji,fj->fi', w['R_pelvis'], w['hip'][s] - w['middle']).mean(0) for w in walks], 0) for s in range(2)]
            r['hip'] = np.stack([r['middle'] + np.einsum('fij,j->fi', r['R_pelvis'], place[s]) for s in range(2)])
            r['pelvis'] = r['hip'].mean(0)
            s = stance(r)
            if s:
                rows.append({**s, 'age': r['age'], 'bmi': r['mass'] / r['height'] ** 2, 'sex': r['sex']})
    line('all adults', rows)
    for name, keep in (('under 40', lambda r: r['age'] < 40), ('40 to 64', lambda r: 40 <= r['age'] < 65), ('65 and more', lambda r: r['age'] >= 65), ('BMI under 25', lambda r: r['bmi'] < 25), ('BMI 30 and more', lambda r: r['bmi'] >= 30)):
        line(name, [r for r in rows if keep(r)])
    other = {}
    for n in STANDING:
        r = people.bvh(n)
        s = stance(r)
        if s:
            other.setdefault(r['who'], []).append(s)
    line('runners\' archive', [{k: float(np.mean([s[k] for s in v])) for k in v[0]} for v in other.values()])
    for kind in ('engine', 'learned'):
        for action, name in (('stand', 'waiting'), ('halt', 'after a walk')):
            at = f'{HERE}/../../out/base-movimento/dump/{action}-{kind}.json'
            if os.path.exists(at):
                ours = [stance({k: np.array(v) if isinstance(v, list) and k not in ('strikes', 'offs') else v for k, v in r.items()}) for r in json.load(open(at))]
                line(f'{kind}, {name}', [s for s in ours if s])
