"""What the recordings say about two rules of movement: the arm unrolls from the shoulder, and shoulders turn against hips
under a steady head.  python -I -B rules.py  ->  out/base-movimento/rules.json and a table

Delay: every stride is a closed curve. The lag is the shift that best lays the elbow (or the wrist) over the shoulder
(circular correlation), beside the lag of the first harmonic alone. Positive: it comes later. One value per person and
band of speed, then the median and the quarters over people.
"""
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)  # python -I leaves it out
import people
import strides as S
from learn import RUNS, STANDING

K = 120  # samples of a stride
STOPS = ['16_08', '16_57', '104_09']


def closed(v):
    v = np.unwrap(v)
    v = v - (v[-1] - v[0]) * np.linspace(0, 1, len(v))
    return v[:-1] - v[:-1].mean()


def lag(a, b, period):
    """Milliseconds that `b` comes after `a`: best shift, and first harmonic. At most a quarter of a stride."""
    fa, fb = np.fft.rfft(a), np.fft.rfft(b)
    c = np.fft.irfft(np.conj(fa) * fb, len(a) * 8)
    k = np.arange(len(c))
    k = np.where(k > len(c) / 2, k - len(c), k)
    c = np.where(abs(k) <= len(c) / 4, c, -np.inf)
    i = int(np.argmax(c))
    r = np.corrcoef(a, np.interp((np.arange(len(a)) + k[i] / 8) % len(a), np.arange(len(a) + 1), np.append(b, b[0])))[0, 1]
    first = -np.angle(fb[1] * np.conj(fa[1])) / (2 * np.pi)
    return k[i] / len(c) * period * 1000, first * period * 1000, r


def hand_angle(rec, s):
    """The hand against the forearm, forward and back as the chest faces."""
    into = lambda v: np.einsum('fji,fj->fi', rec['R_chest'], v)
    angle = lambda v: np.arctan2(v[:, 2], -v[:, 1])
    return np.unwrap(angle(into(rec['hand'][s] - rec['wrist'][s])) - angle(into(rec['wrist'][s] - rec['elbow'][s])))


def amc(name, frames, rate):
    """Wrist of the archive's own files: bending and sideways. The BVH conversion loses them."""
    path = f'{people.DATA}/cmu/{name}.amc'
    if not os.path.exists(path):
        return None
    out = {'lhand': [], 'rhand': []}
    for line in open(path):
        w = line.split()
        if w and w[0] in out:
            out[w[0]].append([float(x) for x in w[1:3]])
    v = np.radians(np.stack([out['lhand'], out['rhand']]))
    return np.stack([people.smooth(S.resample(x, 0, (frames - 1) * 120 / rate, frames), rate, 10) for x in v])


def turning(rec):
    """How fast each joint turns, radians a second. Positions only, so that checks.ts can measure ours the same way."""
    unit, rate = people.unit, rec['rate']
    between = lambda a, b: np.arccos(np.clip((unit(a) * unit(b)).sum(-1), -1, 1))
    into = lambda R, v: unit(np.einsum('fji,fj->fi', R, v))
    hinge = lambda x: abs(np.gradient(x)) * rate
    ball = lambda u: np.linalg.norm(np.gradient(u, axis=0), axis=1) * rate
    out = []
    for s in range(2):
        hip, knee, ankle, sole = rec['hip'][s], rec['knee'][s], rec['ankle'][s], rec['toe'][s] - rec['heel'][s]
        shoulder, elbow, wrist = rec['shoulder'][s], rec['elbow'][s], rec['wrist'][s]
        out.append({'hip': ball(into(rec['R_pelvis'], knee - hip)), 'knee': hinge(between(hip - knee, ankle - knee)), 'ankle': hinge(between(knee - ankle, sole)),
                    'shoulder': ball(into(rec['R_chest'], elbow - shoulder)), 'elbow': hinge(between(shoulder - elbow, wrist - elbow))})
    return out


def measure(rec, zero, speed_from=0.0):
    a, rate, fast = S.angles(rec, zero), rec['rate'], turning(rec)
    out = []
    for s in range(2):
        for t0, t1 in zip(rec['strikes'][s][:-1], rec['strikes'][s][1:]):
            off = [t for t in rec['offs'][s] if t0 < t < t1]
            if len(off) != 1 or not 0.4 < t1 - t0 < 2.2 or t1 * rate > len(rec['pelvis']) - 1:
                continue
            cut = lambda v: S.resample(v.reshape(len(v), -1), t0 * rate, t1 * rate, K + 1).reshape(K + 1, *v.shape[1:]) if v.ndim > 1 else S.resample(v, t0 * rate, t1 * rate, K + 1)
            p, T = cut(rec['pelvis']), t1 - t0
            speed = np.hypot(*(p[-1] - p[0])[[0, 2]]) / T
            if speed < speed_from:
                continue
            row = {'who': rec['who'], 'speed': speed, 'period': T, 'floor': off[0] - t0}
            for k, v in fast[s].items():
                row[f'{k}Speed'] = v[int(t0 * rate):int(t1 * rate) + 1].max()
            flex, elbow = closed(cut(a['arms'][s][0])), closed(cut(a['arms'][s][3]))
            row.update(shoulderRange=np.ptp(flex), elbowRange=np.ptp(elbow))
            row['elbow'], row['elbowFirst'], row['elbowFit'] = lag(flex, elbow, T)
            for name, v in rec['wrists'][s].items() if rec.get('wrists') else ():
                v = closed(cut(v))
                row[f'{name}Range'] = np.ptp(v)
                row[name], row[f'{name}First'], row[f'{name}Fit'] = lag(flex, v, T)
                after, _, fit = lag(elbow, v, T)
                # a small or shaky swing of the hand has no lag to read
                if name == 'hand' and fit > 0.7 and np.ptp(v) < np.radians(40):
                    row['handAfterElbow'] = after
            hips, chest = closed(cut(a['turn'])), closed(cut(np.arctan2(rec['R_chest'][:, 0, 2], rec['R_chest'][:, 2, 2])))
            line = rec['shoulder'][0] - rec['shoulder'][1]
            shoulders = closed(cut(np.arctan2(-line[:, 2], line[:, 0])))
            row.update(hips=np.ptp(hips), chest=np.ptp(chest), shoulders=np.ptp(shoulders), twist=np.ptp(chest - hips), shoulderTwist=np.ptp(shoulders - hips))
            row['against'] = np.degrees(np.angle(np.fft.rfft(shoulders)[1] * np.conj(np.fft.rfft(hips)[1])))
            row['lean'] = float(np.mean(cut(np.arctan2(-rec['R_chest'][:, 1, 2], rec['R_chest'][:, 1, 1])))) - zero['chest']
            # the leg in the air, seen from the side: what it bends, how high the parts of the foot go, when the knee passes
            swing = np.linspace(off[0], t1, 41) * rate
            lift = lambda v: np.interp(swing, np.arange(len(v)), v)
            hip, knee, ankle = rec['hip'][s], rec['knee'][s], rec['ankle'][s]
            lean = lambda a, b: np.arctan2(b[:, 2] - a[:, 2], a[:, 1] - b[:, 1])
            thigh, shin = lean(hip, knee), lean(knee, ankle)
            row.update(thighBack=-cut(thigh).min(), thighAhead=cut(thigh).max(), hipBack=-cut(thigh + a['tilt']).min(), kneeMax=cut(thigh - shin).max(), kneeMaxAt=float(np.argmax(cut(thigh - shin))) / K,
                       thighZeroAt=float((off[0] - t0 + (t1 - off[0]) * np.argmax(lift(thigh) > 0) / 40) / T), kneeLand=cut(thigh - shin)[0])
            toe, heel = rec['toe'][s][:, 1], rec['heel'][s][:, 1]
            toe0, heel0 = np.percentile(toe, 3), np.percentile(heel, 3)
            row.update(toeLow=lift(toe)[14:30].min() * 100 - toe0 * 100, toeHigh=lift(toe).max() * 100 - toe0 * 100, heelHigh=lift(heel).max() * 100 - heel0 * 100)
            # how far apart the feet stand, and how far the hips go from side to side, centimetres
            o, mid = 1 - s, (off[0] + t0) / 2 * rate
            other = [t for t in rec['strikes'][o] if t0 < t < t1]
            if other:
                side = 1 - 2 * s
                a0, a1 = S.resample(rec['ankle'][s], t0 * rate + 0.15 * T * rate, t0 * rate + 0.4 * T * rate, 7).mean(0), S.resample(rec['ankle'][o], other[0] * rate + 0.15 * T * rate, min(len(rec['pelvis']) - 1, other[0] * rate + 0.4 * T * rate), 7).mean(0)
                go = (p[-1] - p[0])[[0, 2]] / np.linalg.norm((p[-1] - p[0])[[0, 2]])
                d = a0 - a1
                row['width'] = side * (d[0] * go[1] - d[2] * go[0]) * 100
                row['sway'] = np.ptp(closed(p[:, 0] * go[1] - p[:, 2] * go[0])) * 100
                hp = cut(rec['R_pelvis'])
                row['hipDrop'] = np.degrees(np.ptp(closed(np.arcsin(np.clip(hp[:, 1, 0], -1, 1)))))
            if 'head' in rec:
                nod = lambda R: np.arctan2(-R[:, 1, 2], R[:, 1, 1])
                roll = lambda R: np.arcsin(np.clip(R[:, 1, 0], -1, 1))
                row.update(headNod=np.ptp(closed(cut(nod(rec['R_head'])))), headRoll=np.ptp(closed(cut(roll(rec['R_head'])))),
                           headTurn=np.ptp(closed(cut(np.arctan2(rec['R_head'][:, 0, 2], rec['R_head'][:, 2, 2])))),
                           chestNod=np.ptp(closed(cut(nod(rec['R_chest'])))), chestRoll=np.ptp(closed(cut(roll(rec['R_chest'])))),
                           headRise=np.ptp(closed(cut(rec['head'][:, 1]))) * 100, hipRise=np.ptp(closed(cut(rec['pelvis'][:, 1]))) * 100)
            out.append(row)
    return out


ANGLES = 'shoulderRange elbowRange handRange bendRange sidewaysRange hips chest shoulders twist shoulderTwist lean headNod headRoll headTurn chestNod chestRoll thighBack thighAhead hipBack kneeMax kneeLand hipSpeed kneeSpeed ankleSpeed shoulderSpeed elbowSpeed'.split()


def table(rows, bands):
    out = {}
    for lo, hi in bands:
        rs = [r for r in rows if lo <= r['speed'] < hi]
        who = {}
        for r in rs:
            who.setdefault(r['who'], []).append(r)
        if not who:
            continue
        cell = {'people': len(who), 'strides': len(rs)}
        for k in sorted({k for r in rs for k in r} - {'who'}):
            v = [np.median([r[k] for r in q if k in r]) for q in who.values() if any(k in r for r in q)]
            v = np.degrees(v) if k in ANGLES else np.array(v)
            cell[k] = [round(float(x), 3 if k in ('period', 'floor', 'speed') or k.endswith('Fit') else 1) for x in np.percentile(v, [50, 25, 75])] + [len(v)]
        out[f'{lo}-{hi}'] = cell
    return out


def walks():
    recs = list(people.van_criekinge())
    zero = S.zero_of([r for r in recs if r['still'] and r['age'] < 40])
    rows = []
    for r in recs:
        if not r['still']:
            if r['hand'] is not None:
                r['wrists'] = [{'hand': hand_angle(r, s)} for s in range(2)]
            rows += measure(r, zero)
    return rows


def speeds_walked():
    """The same adults slow, at ease and fast (Lencioni); one stride each time, no head and no hand. The chest is the line of the shoulders."""
    recs = [r for r in people.lencioni(('Walking',)) if r]
    zero = S.zero_of([r for r in recs if r['age'] < 40])
    rows = []
    for r in recs:
        n, s = len(r['pelvis']) / r['rate'], 0 if r['foot'][0] == 'L' else 1
        off = [t for t in S.contacts(r)['offs'][s] if 0.5 * n < t < 0.75 * n]
        r['strikes'], r['offs'] = [[], []], [[], []]
        r['strikes'][s], r['offs'][s] = [0, n - 1.01 / r['rate']], off[:1]
        rows += measure(r, zero)
    return rows


def straight(r):
    d = np.gradient(people.smooth(r['pelvis'], r['rate'], 2), axis=0)[:, [0, 2]] * r['rate']
    return people.turn(r, np.median(np.unwrap(np.arctan2(d[:, 0], d[:, 1]))[np.hypot(*d.T) > 1]))


def runs(zero):
    rows = []
    for n in RUNS:
        r = people.bvh(n)
        r.update(S.contacts(r, 0.05, 2.0))
        r = straight(r)
        w = amc(n, len(r['pelvis']), r['rate'])
        if w is not None:
            r['wrists'] = [{'bend': w[s][:, 0], 'sideways': w[s][:, 1]} for s in range(2)]
        rows += [q for q in measure(r, zero, 2.2) if q['floor'] / q['period'] < 0.45]
    return rows


def stops(zero):
    """From the last moment at nine tenths of the top speed until the body stands."""
    out = {}
    for n in STOPS:
        r = straight(people.bvh(n))
        v = np.linalg.norm(np.gradient(people.smooth(r['pelvis'], r['rate'], 3), axis=0)[:, [0, 2]], axis=1) * r['rate']
        top = int(np.argmax(v))
        a = top + int(np.flatnonzero(v[top:] > 0.9 * v[top])[-1])
        still = np.flatnonzero(v[a:] < 0.15)
        b = a + int(still[0]) if len(still) else len(v) - 1
        q, c = S.angles(r, zero), slice(a, b + 1)
        yaw = lambda R: np.unwrap(np.arctan2(R[:, 0, 2], R[:, 2, 2]))[c]
        nod = lambda R: np.arctan2(-R[:, 1, 2], R[:, 1, 1])[c]
        line = r['shoulder'][0] - r['shoulder'][1]
        shoulders = np.unwrap(np.arctan2(-line[:, 2], line[:, 0]))[c]
        d = lambda x: round(float(np.degrees(np.ptp(x))), 1)
        fast = {f'{k}Speed': round(float(np.degrees(max(side[k][c].max() for side in turning(r))))) for k in ('hip', 'knee', 'ankle', 'shoulder', 'elbow')}
        out[n] = {**fast, 'from': round(float(v[a]), 2), 'seconds': round((b - a) / r['rate'], 2), 'stands': bool(len(still)), 'twist': d(yaw(r['R_chest']) - yaw(r['R_pelvis'])),
                  'shoulderTwist': d(shoulders - yaw(r['R_pelvis'])), 'headNod': d(nod(r['R_head'])), 'chestNod': d(nod(r['R_chest'])),
                  'headTurn': d(yaw(r['R_head'])), 'chestTurn': d(yaw(r['R_chest'])), 'hipTurn': d(yaw(r['R_pelvis'])), 'headRoll': d(np.arcsin(np.clip(r['R_head'][:, 1, 0], -1, 1))[c])}
    return out


def compare(action, kinds=('engine', 'learned'), speed=''):
    """Recorded people beside both sides on our body (dump.ts), measured by the same code."""
    rows = walks() if action == 'walk' else runs(S.zero_of([people.bvh(n) for n in STANDING]))
    sides = {}
    for kind in kinds:
        path = f'{HERE}/../../out/base-movimento/dump/{action}-{kind}{speed}.json'
        q = []
        for rec in json.load(open(path)):
            for k, v in rec.items():
                if isinstance(v, list) and k not in ('strikes', 'offs'):
                    rec[k] = np.array(v)
            rec['wrists'] = [{'hand': hand_angle(rec, s)} for s in range(2)]
            q += measure(rec, {'tilt': 0, 'chest': 0, 'head': 0})
        sides[kind] = q
    v = [r['speed'] for q in sides.values() for r in q]
    lo, hi = min(v) - 0.03, max(v) + 0.03
    cells = [next(iter(table(q, [(lo, hi)]).values())) for q in (rows, *sides.values())]
    print(action, f'{lo:.2f} to {hi:.2f} m/s;', cells[0]['people'], 'people recorded')
    print(f"{'':15s} {'recorded':>8s} {'(quarters)':>18s}" + ''.join(f'{k:>10s}' for k in kinds))
    for k in cells[0]:
        if isinstance(cells[0][k], list) and not k.endswith(('First', 'Fit')) and k in cells[1]:
            m, a, b, _ = cells[0][k]
            print(f'{k:15s} {m:8} {f"{a} to {b}":>18s}' + ''.join(f"{c[k][0]:>9}{' ' if a <= c[k][0] <= b else '*'}" for c in cells[1:]))


if __name__ == '__main__' and len(sys.argv) > 1:
    compare(*sys.argv[1:2], speed=''.join(f'-{x}' for x in sys.argv[2:3]))
elif __name__ == '__main__':
    zero = S.zero_of([people.bvh(n) for n in STANDING])
    walk, run = walks(), runs(zero)
    out = {'walk': table(walk, [(0.4, 1.0), (1.0, 1.25), (1.25, 1.5), (1.5, 2.2)]), 'walk, other laboratory': table(speeds_walked(), [(0.4, 0.8), (0.8, 1.2), (1.2, 1.6), (1.6, 2.6)]),
           'run': table(run, [(2.2, 3.0), (3.0, 4.0), (4.0, 6.0)]), 'stop': stops(zero)}
    # the highest turning speed in the reference: 95 of 100 strides stay under it, which leaves out glitches of the markers
    out['fastest'] = {what: {k: round(float(np.degrees(np.percentile([q[f'{k}Speed'] for q in rows], 95)))) for k in ('hip', 'knee', 'ankle', 'shoulder', 'elbow')} for what, rows in (('walk', walk), ('run', run))}
    os.makedirs(f'{HERE}/../../out/base-movimento', exist_ok=True)
    json.dump(out, open(f'{HERE}/../../out/base-movimento/rules.json', 'w'), indent=1)
    for what in ('walk', 'walk, other laboratory', 'run'):
        for band, cell in out[what].items():
            print(what, band, 'm/s', cell['people'], 'people', cell['strides'], 'strides')
            for k, v in cell.items():
                if isinstance(v, list):
                    print(f'   {k:15s} {v[0]:8} ({v[1]} to {v[2]}) n={v[3]}')
    for k, v in out['stop'].items():
        print('stop', k, v)
    print('fastest, degrees a second', out['fastest'])
