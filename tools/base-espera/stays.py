"""MOTION_DATA=<folder> python -I -B stays.py: how long both arms are left as they are, and who begins a turn of the body."""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from measure import angles, arms, person, runs, side_by_side, steps  # noqa: E402
from read import RATE, everyone, smooth  # noqa: E402

RESTS = {'hang|hang', 'crossed|crossed', 'behind|behind', 'held in front|held in front', 'on the hip|on the hip', 'on the hip|hang', 'hang|on the hip'}


def poses(rec):
    """One word for both arms; what lasts less than 0.7 s belongs to the one before."""
    names = arms(side_by_side(rec)[0])
    both = [f'{a}|{b}' for a, b in zip(names['l'], names['r'])]
    p = person(rec)
    lively = p['shifts a minute'] / 12 + p['arm changes a minute'] / 10 + p['pelvis cm/s'] / 2.7
    return lively, runs(both, 0.7), len(both)


def deciles(held):
    """Kaplan-Meier: a rest the recording cuts off counts for as long as it was seen."""
    held, left, out, parts = sorted(held), 1.0, [], [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1]
    for i, (seconds, ended) in enumerate(held):
        if ended:
            left *= 1 - 1 / (len(held) - i)
        while parts and left <= parts[0] + 1e-9:
            out.append(round(seconds, 1))
            parts.pop(0)
    return out


def hand_speed(rec, first, last):
    """The fastest wrist against shoulders and neck, m/s, while nothing in the recording is torn."""
    chest = (rec['shoulder_l'] + rec['shoulder_r'] + rec['neck']) / 3
    speed = [np.linalg.norm(np.gradient(smooth(rec[f'wrist_{s}'] - chest, 10), axis=0), axis=1) * RATE for s in 'lr']
    return max(np.where(rec['ok'], v, 0)[first:last].max() for v in speed)


def turns(rec):
    """Turns of the hips of more than 35 degrees: fastest hand, how far, steps, and seconds from the hips to head and chest at a fifth of the way."""
    body, _ = side_by_side(rec)
    a, out, i = angles(rec, body), [], 0
    hips = smooth(a['hip yaw'], 3)
    speed, feet = np.gradient(hips) * RATE, steps(body, rec)
    while i < len(hips):
        if abs(speed[i]) < 12:
            i += 1
            continue
        j, way = i, np.sign(speed[i])
        while j + 1 < len(hips) and (speed[j + 1:j + 10] * way > 12).any():
            j += 1
        if abs(hips[j] - hips[i]) > 35 and i > 25 and j < len(hips) - 25:
            at = {}
            for k in ('hip yaw', 'shoulder yaw', 'head yaw'):
                y = smooth(a[k], 2)[i - 22:j + 15] * way
                low = int(np.argmin(y[:20]))
                at[k] = (low + int(np.argmax(y[low:] >= y[low] + 0.2 * (y.max() - y[low])))) / RATE
            out.append([rec['who'], hand_speed(rec, max(0, i - 15), j + 15), abs(hips[j] - hips[i]), len([f for f in feet if f[1] > i - 9 and f[0] < j + 9]), at['head yaw'] - at['hip yaw'], at['shoulder yaw'] - at['hip yaw']])
        i = j + 1
    return out


if __name__ == '__main__':
    recordings = list(everyone('idle'))
    people = sorted((poses(r) for r in recordings), key=lambda p: p[0])
    third = [people[k * len(people) // 3:(k + 1) * len(people) // 3] for k in range(3)]
    print('seconds the arms rest, nine that part each hundred into ten')
    for name, group in zip(('calm', 'middle', 'restless', 'all'), third + [people]):
        print(f'  {name:9s}', deciles([((e - i) / RATE, e < n) for _, r, n in group for w, i, e in r if w in RESTS]))
    for wide in (5, 10):
        count = np.array([sum(a <= i < a + wide * RATE for _, i, _ in r[1:]) for _, r, n in people for a in range(0, n - wide * RATE, RATE)])
        print(f'changes within {wide} s: none in {np.mean(count == 0):.2f}, three or more in {np.mean(count >= 3):.3f}')
    found = [t for r in recordings for t in turns(r)]
    hand, size, feet, head, chest = np.array([t[1:] for t in found], float).T
    print(f'{len(found)} turns by {len({t[0] for t in found})} people, {size.min():.0f} to {size.max():.0f} degrees, steps {int(feet.min())} to {int(feet.max())}')
    print('seconds the head is after the hips, 10 50 90:', np.percentile(head, [10, 50, 90]).round(2), 'chest:', np.percentile(chest, [10, 50, 90]).round(2))
    print(f'head first {np.mean(head < -0.1):.2f}, together {np.mean(abs(head) <= 0.1):.2f}, hips first {np.mean(head > 0.1):.2f}')
    print('fastest hand of a turn, m/s, 10 50 90 and the most:', np.percentile(hand, [10, 50, 90, 100]).round(2), 'fastest five:', np.sort(hand)[-5:].round(2))
