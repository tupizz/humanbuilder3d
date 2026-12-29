"""How people come off a flight of stairs: python -I -B leave.py

Around the landing that ends a staircase of two steps (Lencioni et al. 2019), every tenth of a second: speed, height of the hips
over the lower floor, both knees, and how far the foot still on the last step is from the landed one. The recordings end there:
the people stop, and none of them walks on.
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves it out
import people
import strides as S
from stairs import moments

T = np.arange(-0.6, 1.6, 0.1)
lean = lambda b, e: np.degrees(np.arctan2(e[:, 2] - b[:, 2], b[:, 1] - e[:, 1]))


def around(r):
    s = 0 if r['foot'][0] == 'L' else 1
    o, rate, when = 1 - s, r['rate'], moments(r, s)
    if when is None:
        return None
    land, leave = when[1:]
    L, hips, n = S.leg_length(r), r['pelvis'], len(r['pelvis'])
    at = lambda t: int(np.clip(round(t * rate), 0, n - 1))
    speed = np.gradient(hips[:, 2]) * rate
    knee = [lean(r['hip'][q], r['knee'][q]) - lean(r['knee'][q], r['ankle'][q]) for q in (0, 1)]
    floor = np.median(r['ankle'][o][at(land + 0.1):at(land + 0.3), 1])
    rows = np.full((len(T), 5), np.nan)
    for j, t in enumerate(T):
        if 0 <= land + t < n / rate:
            k = at(land + t)
            rows[j] = np.mean(speed[max(0, k - 3):k + 4]), (hips[k, 1] - floor) / L, knee[o][k], knee[s][k], (r['ankle'][s][k, 2] - r['ankle'][o][k, 2]) / L
    return {'who': r['who'], 'end': n / rate - land, 'leave': leave - land, 'rows': rows}


if __name__ == '__main__':
    out = [q for q in (around(r) for r in people.lencioni(('StepDown',)) if r and r['age'] >= 18) if q]
    print(len(out), 'landings of', len({q['who'] for q in out}), 'people; recorded for so many seconds after:', np.percentile([q['end'] for q in out], [5, 50, 95]).round(2),
          '; the foot behind leaves after', np.median([q['leave'] for q in out]).round(2))
    print('seconds, landings, speed, hips over the floor (legs), landed knee, knee behind, foot behind against the landed one (legs)')
    x = np.stack([q['rows'] for q in out])
    for j, t in enumerate(T):
        print(f'{t:+.1f} {np.isfinite(x[:, j, 0]).sum():3d}', ' '.join(f'{np.nanmedian(x[:, j, k]):.{d}f}+-{np.nanstd(x[:, j, k]):.{d}f}' for k, d in enumerate((2, 3, 0, 0, 2))))
