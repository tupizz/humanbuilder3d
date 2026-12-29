"""How far arms go on stairs: python -I -B armstairs.py

Of the recordings of a staircase of two steps, and of a few people on longer flights in another collection: the range of the
upper arm (seen from the side, against the trunk), of the elbow, and of the hand ahead and behind the hips, over one whole step
of a flight and over the strides of the same people on the level.
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves it out
import people
import stairs
import strides as S

LONG = ('13_35', '13_36', '13_37', '13_38', '14_21', '14_22', '14_23', '83_27', '83_28', '83_30', '83_34', '111_27', '113_19', '113_20', '114_07', '114_08', '114_09')


def ranges(r, zero, t0, t1):
    """Degrees of upper arm and elbow, and shares of the leg the hand travels: for both arms."""
    a, L, rate = S.angles(r, zero), S.leg_length(r), r['rate']
    i, j = int(t0 * rate), int(t1 * rate)
    out = []
    for s in range(2):
        v = r['wrist'][s][i:j, 2] - r['pelvis'][i:j, 2]
        out.append([np.degrees(np.ptp(np.unwrap(a['arms'][s][0][i:j]))), np.degrees(np.ptp(a['arms'][s][3][i:j])), np.ptp(v) / L])
    return np.mean(out, 0)


def say(name, who):
    x = np.stack([np.nanmean(v, 0) for v in who.values()])
    q = np.percentile(x, (10, 50, 90), axis=0)
    print(f'{name:22s} {len(x):3d} people | upper arm {q[1, 0]:4.0f} ({q[0, 0]:.0f} to {q[2, 0]:.0f}) | elbow {q[1, 1]:4.0f} ({q[0, 1]:.0f} to {q[2, 1]:.0f}) | hand {q[1, 2]:.2f} ({q[0, 2]:.2f} to {q[2, 2]:.2f}) of the leg')


if __name__ == '__main__':
    zero = S.zero_of([r for r in people.lencioni(('Walking',)) if r and r['age'] < 40])
    who = {'Walking': {}, 'StepUp': {}, 'StepDown': {}}
    for r in people.lencioni(('Walking', 'StepUp', 'StepDown')):
        if r is None or r['age'] < 18:
            continue
        if r['task'] == 'Walking':
            seconds = len(r['pelvis']) / r['rate']
            if seconds > 1.0:
                mid, half = seconds / 2, min(0.55, seconds / 2)
                who['Walking'].setdefault(r['who'], []).append(ranges(r, zero, mid - half, mid + half))
            continue
        when = stairs.moments(r, 0 if r['foot'][0] == 'L' else 1)
        # one step is half of a cycle: from one end of the swing to about the other
        if when and when[1] < 1.6:
            who[r['task']].setdefault(r['who'], []).append(ranges(r, zero, 0, when[1]))
    for k, v in who.items():
        say(k, v)
    for name in LONG:
        try:
            r = people.bvh(name)
        except (OSError, KeyError) as e:
            print(name, 'cannot be read', type(e).__name__)
            continue
        a, L, rate, n = S.angles(r, zero), S.leg_length(r), r['rate'], len(r['pelvis'])
        low = np.minimum(r['ankle'][0][:, 1], r['ankle'][1][:, 1])
        w = int(1.1 * rate)
        rows = {'up': [], 'down': [], 'level': []}
        for i in range(0, n - w, max(1, w // 4)):
            climb, far = r['pelvis'][i + w, 1] - r['pelvis'][i, 1], np.hypot(*(r['pelvis'][i + w] - r['pelvis'][i])[[0, 2]])
            if far < 0.3:
                continue
            rows['up' if climb > 0.2 else 'down' if climb < -0.2 else 'level' if abs(climb) < 0.05 else 'no'] = rows.get('up' if climb > 0.2 else 'down' if climb < -0.2 else 'level' if abs(climb) < 0.05 else 'no', []) + [ranges(r, zero, i / rate, (i + w) / rate)[:2]]
        print(name, ' '.join(f'{k}: {len(v)} strides, upper arm {np.median([q[0] for q in v]):.0f}, elbow {np.median([q[1] for q in v]):.0f};' for k, v in rows.items() if len(v) and k != 'no'))
