"""MOTION_DATA=<folder> python -I -B cut.py: short pieces of many people waiting, for src/life/waits.json.

A piece begins and ends in a quiet moment with the feet where they were, and goes from one way of holding the arms to
another or stays in one. No file tells who a piece is from: only whether that person was among the calm, the middle or the restless third of the fifty.
"""
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from curves import curves  # noqa: E402
from measure import arms, moves, person, runs, steps  # noqa: E402
from read import RATE, everyone, smooth  # noqa: E402

EVERY = 3  # frames between two samples: ten a second
KEYS = ['left', 'ahead', 'hips', 'twist', 'flex', 'side', 'head yaw', 'head pitch', 'head side'] + [f'{s} {k}' for s in 'lr' for k in ('flex', 'abd', 'rot', 'elbow')]
RESTS = {('hang', 'hang'): 'hang', ('crossed', 'crossed'): 'crossed', ('behind', 'behind'): 'behind', ('held in front', 'held in front'): 'front', ('on the hip', 'on the hip'): 'hips', ('on the hip', 'hang'): 'hip l', ('hang', 'on the hip'): 'hip r'}
HOLDS = {'crossed': 'cross', 'on the hip': 'hip', 'at the face': 'face', 'held in front': 'front', 'behind': 'behind'}  # where a hand lies on the body
EACH = 7  # pieces kept of one way from a rest to another
STAYS, LAPSE = 5, 2  # degrees within which an arm has not moved, and seconds that it then does so for
OUT, BENT = 15, 44  # degrees from which on an arm is held away from the body and bent as on a hip: `measure.py` asks for 50 of the elbow, and some hips are lower


def rest_at(names, i):
    a, b = max(0, i - 5), i + 6
    one = lambda n: max(set(n[a:b]), key=list(n[a:b]).count)  # noqa: E731
    return RESTS.get((one(names['l']), one(names['r'])))


def holds(names, i, j, a, z):
    """Which hold each hand is in, and from which sample on. Only holds of at least a second and a half count, and the rests at both ends."""
    ends = {'crossed': ('cross', 'cross'), 'hips': ('hip', 'hip'), 'hip l': ('hip', ''), 'hip r': ('', 'hip'), 'front': ('front', 'front'), 'behind': ('behind', 'behind')}
    out = {}
    for s in 'lr':
        rows = [[HOLDS.get(n, ''), a, b] for n, a, b in runs(names[s][i:j + 1], 1)]
        kept = []
        for n, k, e in rows:
            n = n if e - k >= 1.5 * RATE or k == 0 or e == j + 1 - i else ''
            if kept and kept[-1][0] == n:
                continue
            kept.append([n, k])
        first, last = (ends.get(r, ('', ''))['lr'.index(s)] for r in (a, z))
        kept[0][0] = first
        if kept[-1][0] != last:
            kept.append([last, max(kept[-1][1] + RATE, j - i - RATE)])
        out[s] = [[n, round(k / EVERY)] for n, k in kept]
    return out


def candidates(rec, lively):
    c, b = curves(rec)
    names = arms(b)
    n = len(c['left'])
    for k in ('hips', 'twist', 'flex', 'side', 'head yaw', 'head pitch', 'head side', 'ahead'):
        c[k] = c[k] - np.median(c[k])
    speed = sum((np.gradient(smooth(c[k], 2)) * RATE) ** 2 for k in KEYS if k not in ('left', 'ahead'))
    speed = np.sqrt(speed) + 60 * np.abs(np.gradient(c['left'])) * RATE
    moved = np.zeros(n, bool)
    for i, j, _, _ in steps(b, rec):
        moved[max(0, i - 3):j + 4] = True
    moved |= ~rec['ok']
    quiet = [i for i in range(8, n - 8) if speed[i] == speed[i - 8:i + 9].min() and speed[i] < 14 and rest_at(names, i) and not moved[i]]
    out = []
    for x, i in enumerate(quiet):
        for j in quiet[x + 1:]:
            if j - i > 14 * RATE:
                break
            if j - i < 3 * RATE or moved[i:j].any():
                continue
            a, z = rest_at(names, i), rest_at(names, j)
            took = j - i
            weight = sum(abs(m[2]) for m in moves(c['left'][i:j], 0.15, 0.08))
            went = {w for s in 'lr' for w, p, q in runs(names[s][i:j]) if q - p > 12}
            out.append({'who': rec['who'], 'lively': lively, 'from': a, 'to': z, 'i': i, 'j': j, 'took': took, 'weight': weight, 'went': went, 'peak': float(speed[i:j].max()), 'mean': float(speed[i:j].mean()), 'curves': c, 'names': names})
    return out


def propped(pieces):
    """Nobody folds their arms yet, and a chin with a hand under the elbow was only recorded out of folded arms and back to them: those pieces keep it and their trunk, head and weight, and before and after it both arms hang as in the middle of the pieces that hang."""
    hanging = [p for p in pieces if p['from'] == p['to'] == 'hang' and all(way == '' for s in 'lr' for way, _ in p['holds'][s])]
    still = {k: int(np.median(np.concatenate([p['curves'][KEYS.index(k)] for p in hanging]))) for k in KEYS if k[:2] in ('l ', 'r ')}
    out = []
    for p in pieces:
        if 'crossed' not in (p['from'], p['to']):
            out.append(p)
            continue
        ways = {s: [way for way, _ in p['holds'][s]] for s in 'lr'}
        for s, o in (('l', 'r'), ('r', 'l')):
            if ways[s] == ['cross', 'face', 'cross'] and ways[o] == ['cross']:
                (_, up), (_, down) = p['holds'][s][1:]
                holds = {s: [['', 0], ['face', up], ['', down]], o: [['', 0], ['cross', up], ['', down]]}
                out.append({**p, 'from': 'hang', 'to': 'hang', 'holds': {k: holds[k] for k in 'lr'}, 'curves': [[still[k]] * len(c) if k in still else c for k, c in zip(KEYS, p['curves'])]})
    return out


def alone(p):
    """One arm folded, and not under a hand at the face: a change that stops halfway."""
    ways = {s: {way for way, _ in p['holds'][s]} for s in 'lr'}
    return any('cross' in ways[s] and 'face' not in ways[o] for s, o in (('l', 'r'), ('r', 'l')))


def adrift(p):
    """A hand that on paper lets go of its hold for a while, or hangs, while its arm stays as it does on a hip: it lay there all along, and on another body it would hang in the air beside it."""
    for s in 'lr':
        arm = [p['curves'][KEYS.index(f'{s} {k}')] for k in ('flex', 'abd', 'elbow')]
        still = lambda i, j: all(max(v[i:j]) - min(v[i:j]) <= STAYS for v in arm)
        long = int(LAPSE * RATE / EVERY)
        ends = [i for _, i in p['holds'][s][1:]] + [len(arm[0])]
        for n, ((way, i), j) in enumerate(zip(p['holds'][s], ends)):
            if way or j - i < long:
                continue
            between = 0 < n < len(ends) - 1 and p['holds'][s][n - 1][0] == p['holds'][s][n + 1][0]
            if between and still(i, j):
                return True
            if any(still(k, k + long) and min(arm[1][k:k + long]) >= OUT and min(arm[2][k:k + long]) >= BENT for k in range(i, j - long + 1)):
                return True
    return False


def choose(found):
    kept = []
    ways = sorted({(c['from'], c['to']) for c in found})
    for way in ways:
        pool = [c for c in found if (c['from'], c['to']) == way]
        if way[0] == way[1]:  # a rest: long ones, with weight or a look or a gesture in them, and calm ones too
            limit, score = EACH * 2, lambda c: c['took'] / RATE / 6 + min(c['weight'], 1) + 0.5 * len(c['went'] - {'hang'}) + min(c['mean'], 40) / 40
        else:  # a way: short and to the point
            limit, score = EACH, lambda c: -abs(c['took'] / RATE - 4) / 3 - c['peak'] / 900
        pool.sort(key=score, reverse=True)
        used = {}
        for c in pool:
            if used.get(c['who'], 0) >= (2 if way[0] == way[1] else 1) or len([k for k in kept if (k['from'], k['to']) == way]) >= limit:
                continue
            if any(k['who'] == c['who'] and k['i'] < c['j'] and c['i'] < k['j'] for k in kept):
                continue
            used[c['who']] = used.get(c['who'], 0) + 1
            kept.append(c)
    return kept


if __name__ == '__main__':
    recs = list(everyone())
    busy = []
    for r in recs:
        p = person(r)
        busy.append(p['shifts a minute'] / 12 + p['arm changes a minute'] / 10 + p['pelvis cm/s'] / 2.7)
    place = np.argsort(np.argsort(busy)) / (len(busy) - 1)
    found = [c for r, q in zip(recs, place) for c in candidates(r, float(q))]
    kept = choose(found)
    pieces = []
    for c in kept:
        rows = [np.round(c['curves'][k][c['i']:c['j'] + 1:EVERY] * (100 if k in ('left', 'ahead') else 1)).astype(int).tolist() for k in KEYS]
        pieces.append({'from': c['from'], 'to': c['to'], 'lively': min(2, int(c['lively'] * 3)), 'holds': holds(c['names'], c['i'], c['j'], c['from'], c['to']), 'curves': rows})
    # nobody has their hands behind the back, together in front or their arms folded yet: `docs/life.md` says why
    pieces = propped([p for p in pieces if not {'behind', 'front'} & {p['from'], p['to'], *(way for s in 'lr' for way, _ in p['holds'][s])}])
    pieces = [p for p in pieces if not alone(p) and not adrift(p)]
    json.dump({'every': EVERY / RATE, 'keys': KEYS, 'pieces': pieces}, open(sys.argv[1] if len(sys.argv) > 1 else 'src/life/waits.json', 'w'), separators=(',', ':'))
    print(len(found), 'found,', len(kept), 'cut and', len(pieces), 'kept from', len({c['who'] for c in kept}), 'people,', round(sum(c['took'] for c in kept) / RATE), 's')
    for way in sorted({(c['from'], c['to']) for c in kept}):
        k = [c for c in kept if (c['from'], c['to']) == way]
        print(f'{way[0]:8s} -> {way[1]:8s} {len(k):2d}, found {sum((c["from"], c["to"]) == way for c in found):4d}, {np.mean([c["took"] for c in k]) / RATE:.1f} s, weight {np.mean([c["weight"] for c in k]):.2f}')
