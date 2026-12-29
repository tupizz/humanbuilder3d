"""Reads the three data sets into one shape. Metres, seconds; Y up, Z the way of travel, X the person's left.

A recording is a dict: rate, pelvis (middle of the hips), R_pelvis, R_chest, R_head (columns left, up, ahead),
hip, knee, ankle, heel, toe, shoulder, elbow, wrist (each [2, frames, 3], left first), strikes and offs per side.
"""
import glob
import os
import re

import numpy as np

import c3d

DATA = os.environ.get('MOTION_DATA', 'motion')  # the folder of the recordings, README.md
PAIRS = ('hip', 'knee', 'ankle', 'heel', 'toe', 'shoulder', 'elbow', 'wrist')


def unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def frame(left, up=None, ahead=None):
    """Columns left, up, ahead; `left` is kept exactly."""
    x = unit(left)
    if up is not None:
        z = unit(np.cross(x, up))
        y = np.cross(z, x)
    else:
        y = unit(np.cross(ahead, x))
        z = np.cross(x, y)
    return np.stack([x, y, z], -1)


def fill(a):
    """Short holes in a trajectory, linearly."""
    a = np.array(a, float)
    t = np.arange(len(a))
    for k in range(a.shape[-1]):
        ok = np.isfinite(a[:, k])
        if ok.sum() > 2:
            a[~ok, k] = np.interp(t[~ok], t[ok], a[ok, k])
    return a


def smooth(a, rate, cut=8.0):
    """Zero-lag low-pass by a Gaussian of the same half-power frequency."""
    s = rate * 0.1325 / cut
    n = max(1, int(np.ceil(4 * s)))
    w = np.exp(-0.5 * (np.arange(-n, n + 1) / s) ** 2)
    w /= w.sum()
    flat = a.reshape(len(a), -1)
    # ends go on in a straight line
    head = 2 * flat[:1] - flat[n:0:-1] if len(flat) > n else np.repeat(flat[:1], n, 0)
    tail = 2 * flat[-1:] - flat[-2:-n - 2:-1] if len(flat) > n else np.repeat(flat[-1:], n, 0)
    whole = np.concatenate([head, flat, tail])
    return np.stack([np.convolve(whole[:, k], w, 'valid') for k in range(flat.shape[1])], -1).reshape(a.shape)


def turn(rec, yaw):
    """Turns a recording so that heading `yaw` becomes +Z."""
    c, s = np.cos(-yaw), np.sin(-yaw)
    q = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    for k in ('pelvis', *PAIRS, *(('middle',) if 'middle' in rec else ())):
        rec[k] = rec[k] @ q.T
    for k in ('R_pelvis', 'R_chest', 'R_head'):
        rec[k] = q @ rec[k]
    return rec


def heading(rec):
    d = rec['pelvis'][-1] - rec['pelvis'][0]
    if np.hypot(d[0], d[2]) < 0.4:
        d = rec['R_pelvis'][:, :, 2].mean(0)
    return np.arctan2(d[0], d[2])


def hip_centres(R, middle, knee, along):
    """The hip is where the thigh axis of the laboratory stays fixed in the pelvis."""
    out = []
    for s in range(2):
        a = np.concatenate([np.tile(np.eye(3), (len(middle), 1, 1)), -np.einsum('fji,fj->fi', R, along[s])[:, :, None]], -1).reshape(-1, 4)
        b = np.einsum('fji,fj->fi', R, knee[s] - middle).reshape(-1)
        c = np.linalg.lstsq(a, b, rcond=None)[0]
        out.append(knee[s] + along[s] * c[3])
    return np.stack(out)


def van_criekinge():
    """138 adults of 21 to 86 walking barefoot at the speed they choose; file 0 of each stands still."""
    rows = {int(i): (int(a), 1 if s == 'M' else 0, float(m), float(h) / 1000) for i, a, s, m, h in
            re.findall(r'SUBJ(\d+)\s+(\d+)\s+([MF])\s+([\d.]+)\s+(\d+)\s+\d+', open(f'{DATA}/walk-vancriekinge/sup.txt').read().split('Supplementary Table 2')[0])}
    base = glob.glob(f'{DATA}/walk-vancriekinge/x/*/')[0]
    for i in range(1, 139):
        age, sex, mass, height = rows[i]
        for path in sorted(glob.glob(f'{base}SUBJ{i:02d}/*.c3d')):
            d = c3d.read(path)
            p = {k.split(':')[-1]: v for k, v in d['points'].items()}
            if 'TRXO' not in p or np.isfinite(p['TRXO'][:, 0]).sum() < 60:
                continue
            seen = np.isfinite(p['PELO'][:, 0]) & np.isfinite(p['TRXO'][:, 0]) & np.isfinite(p['LTIO'][:, 0]) & np.isfinite(p['RTIO'][:, 0])
            if seen.sum() < 60:
                continue
            a, b = np.flatnonzero(seen)[[0, -1]]
            q = {k: smooth(fill(v[a:b + 1]) @ np.array([[0, 0, 1], [1, 0, 0], [0, 1, 0]]) / 1000, d['rate'], 10) for k, v in p.items() if (k in NEEDED or k[1:] == 'HNO') and np.isfinite(v[a:b + 1, 0]).sum() > 30}
            if any(k not in q for k in NEEDED if not k.endswith('FIN')):
                continue
            R = lambda n: frame(q[n + 'L'] - q[n + 'O'], q[n + 'P'] - q[n + 'O'])
            two = lambda n: np.stack([q['L' + n], q['R' + n]])
            along = np.stack([unit(q[s + 'FEP'] - q[s + 'FEO']) for s in 'LR'])
            rec = {'rate': d['rate'], 'pelvis': q['PELO'], 'R_pelvis': R('PEL'), 'R_chest': frame(q['TRXO'] - q['TRXL'], q['TRXO'] - q['TRXP']), 'R_head': R('HED'),
                   'hip': two('FEO'), 'knee': two('FEO'), 'ankle': two('TIO'), 'heel': two('HEE'), 'toe': two('TOE'),
                   'shoulder': two('CLO'), 'elbow': two('HUO'), 'wrist': two('RAO')}
            rec['head'] = q['HEDO']
            hand = [q.get(k + 'HNO') for k in 'LR']
            rec['hand'] = np.stack(hand) if all(h is not None for h in hand) else None
            rec['middle'] = rec['pelvis']
            rec['hip'] = hip_centres(rec['R_pelvis'], rec['pelvis'], rec['knee'], along)
            rec['pelvis'] = rec['hip'].mean(0)
            start = a / d['rate']
            for name, what in (('strikes', 'strike'), ('offs', 'off')):
                rec[name] = [[t - start for c, w, t in d['events'] if w == what and c == s and 0 <= t - start < (b - a) / d['rate']] for s in 'LR']
            rec.update(source='vc', who=f'vc{i}', age=age, sex=sex, mass=mass, height=height, still=path.endswith('(0).c3d'), name=os.path.basename(path)[:-4])
            yield turn(rec, heading(rec))


NEEDED = [s + n + a for s in 'LR' for n in ('FE', 'TI', 'CL', 'HU', 'RA') for a in 'O'] + ['LFEP', 'RFEP'] + [n + a for n in ('PEL', 'TRX', 'HED') for a in 'OLP'] + ['LHEE', 'RHEE', 'LTOE', 'RTOE']


def lencioni(tasks=('Walking', 'StepUp', 'StepDown'), youngest=18):
    """Adults of 20 to 72 walking at several speeds and on two wooden steps. The children of the set are left out."""
    from scipy.io import loadmat
    for path in sorted(glob.glob(f'{DATA}/stairs-lencioni/Subject*.mat')):
        s = loadmat(path, squeeze_me=True, struct_as_record=False)['s']
        if s.Age < youngest:
            continue
        names = [str(n).strip() for n in s.MarkerVarName]
        for i, d in enumerate(np.atleast_1d(s.Data)):
            if d.Task.strip() not in tasks:
                continue
            m = np.array(d.Marker, float)
            if m.shape[1] < 60:
                continue
            yield from_markers({'marker': {n[1:]: m[[names.index('X' + n[1:]), names.index('Y' + n[1:]), names.index('Z' + n[1:])]].T for n in names if n[0] == 'X'},
                   'task': d.Task.strip(), 'foot': str(d.Foot), 'speed': float(d.speed) if np.size(d.speed) == 1 else np.nan, 'rate': float(s.KinFreq), 'who': 'le' + re.sub(r'\D', '', os.path.basename(path)),
                   'age': int(s.Age), 'sex': int(str(s.Gender).strip().upper() == 'M'), 'mass': float(s.BM), 'height': float(s.BH) / 100, 'name': f'{os.path.basename(path)[:-4]}-{i}'})


def from_markers(d):
    """Joint centres from the markers of Lencioni et al.: hips by Harrington et al. 2007, knee and ankle inwards from the outer marker."""
    rate, turned = d['rate'], np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0]])
    m = {k: smooth(fill(v) @ turned, rate, 10) if np.isfinite(v[:, 0]).sum() > 30 else None for k, v in d.pop('marker').items()}
    need = [s + n for s in ('Lx', 'Rx') for n in ('Asis', 'LatCon', 'LatMal', 'Heel', 'Toe1', 'Should', 'Elbow', 'Wrist')] + ['C7', 'Psis', 'maxkif']
    if any(m.get(k) is None for k in need):
        return None
    two = lambda n: np.stack([m['Lx' + n], m['Rx' + n]])
    asis = two('Asis')
    left, middle = asis[0] - asis[1], asis.mean(0)
    width, depth = np.linalg.norm(left, axis=1).mean(), np.linalg.norm(middle - m['Psis'], axis=1).mean()
    R = frame(left, ahead=middle - m['Psis'])
    hip = np.stack([middle + np.einsum('fij,j->fi', R, [g * (0.33 * width + 0.0073), -0.30 * width - 0.0109, -0.24 * depth - 0.0099]) for g in (1, -1)])
    inwards = np.stack([-R[:, :, 0], R[:, :, 0]])
    shoulder = two('Should')
    d.update(pelvis=hip.mean(0), hip=hip, knee=two('LatCon') + 0.05 * inwards, ankle=two('LatMal') + 0.035 * inwards, heel=two('Heel'), toe=two('Toe1'),
             shoulder=shoulder - [0, 0.03, 0], elbow=two('Elbow'), wrist=two('Wrist'), R_pelvis=R, R_chest=frame(shoulder[0] - shoulder[1], up=m['C7'] - m['maxkif']), source='le', still=False)
    d['R_head'] = d['R_chest'].copy()
    return turn(d, heading(d))


def skeleton(path, skip=0, t0=0, t1=1e9):
    """Joint places and turns of a BVH file by forward kinematics, in its own units, at about 60 frames a second."""
    joints, stack, at, lines, rate = [], [], 0, [], 0
    with open(path, encoding='latin1') as f:
        for line in f:
            w = line.split()
            if not w:
                continue
            if w[0] in ('ROOT', 'JOINT', 'End'):
                joints.append({'name': w[1] if w[0] != 'End' else joints[stack[-1]]['name'] + 'End', 'parent': stack[-1] if stack else -1, 'order': []})
                stack.append(len(joints) - 1)
            elif w[0] == 'OFFSET':
                joints[stack[-1]]['offset'] = np.array([float(v) for v in w[1:4]])
            elif w[0] == 'CHANNELS':
                joints[stack[-1]].update(order=w[2:], at=at)
                at += int(w[1])
            elif w[0] == '}':
                stack.pop()
            elif w[0] == 'Frame':
                rate = 1 / float(w[-1])
                break
        step = max(1, round(rate / 60))
        for i, line in enumerate(f):
            t = (i - skip) / rate
            if t > t1:
                break
            if i >= skip and t >= t0 and (i - skip) % step == 0 and line.strip():
                lines.append([float(x) for x in line.split()])
    v, rate = np.array(lines), rate / step
    P, R = {}, {}
    for j in joints:
        r, t = np.tile(np.eye(3), (len(v), 1, 1)), np.tile(j['offset'], (len(v), 1))
        for k, c in enumerate(j['order']):
            x = v[:, j['at'] + k]
            if c.endswith('position'):
                t[:, 'XYZ'.index(c[0])] = x + (j['offset']['XYZ'.index(c[0])] if j['parent'] >= 0 else 0)
            else:
                a, axis = np.radians(x), 'XYZ'.index(c[0])
                q = np.zeros((len(v), 3, 3))
                i1, i2 = (axis + 1) % 3, (axis + 2) % 3
                q[:, axis, axis], q[:, i1, i1], q[:, i2, i2], q[:, i1, i2], q[:, i2, i1] = 1, np.cos(a), np.cos(a), -np.sin(a), np.sin(a)
                r = r @ q
        if j['parent'] < 0:
            P[j['name']], R[j['name']] = t, r
        else:
            q = joints[j['parent']]['name']
            P[j['name']], R[j['name']] = P[q] + np.einsum('fij,fj->fi', R[q], t), R[q] @ r
    return P, R, rate


def bvh(name):
    """One trial of the CMU database."""
    P, R, rate = skeleton(f'{DATA}/cmu-bvh/{name}.bvh', 1)  # the first frame is a T-pose that the conversion added
    scale = 2.54 / 0.45 / 100
    two = lambda n: smooth(np.stack([P['Left' + n], P['Right' + n]], 1) * scale, rate, 10).transpose(1, 0, 2)
    rec = {'rate': rate, 'hip': two('UpLeg'), 'knee': two('Leg'), 'ankle': two('Foot'), 'toe': two('ToeBase'), 'shoulder': two('Arm'), 'elbow': two('ForeArm'), 'wrist': two('Hand'),
           'finger': two('HandIndex1') if 'LeftHandIndex1' in P else two('Hand'), 'R_pelvis': R['Hips'], 'R_chest': R['Spine1'], 'R_head': R['Head'], 'head': smooth(P['Head'] * scale, rate, 10), 'source': 'cmu', 'who': 'cmu' + name.split('_')[0], 'name': name}
    rec['heel'] = rec['ankle'] - 0.25 * (rec['toe'] - rec['ankle']) * [1, 0, 1]
    rec['R_foot'] = np.stack([R['LeftFoot'], R['RightFoot']])
    rec['pelvis'] = rec['hip'].mean(0)
    return rec


def andy(name, t0=0, t1=1e9):
    """A part of one trial of AndyData-lab-onePerson, whose suit of inertial sensors writes centimetres and other names."""
    P, R, rate = skeleton(glob.glob(f'{DATA}/andydata/bvh/*{name}*.bvh')[0], 0, t0, t1)
    two = lambda n: smooth(np.stack([P['Left' + n], P['Right' + n]], 1) / 100, rate, 10).transpose(1, 0, 2)
    rec = {'rate': rate, 'hip': two('Hip'), 'knee': two('Knee'), 'ankle': two('Ankle'), 'toe': two('Toe'), 'shoulder': two('Shoulder'), 'elbow': two('Elbow'), 'wrist': two('Wrist'), 'finger': two('WristEnd'),
           'R_pelvis': R['Hips'], 'R_chest': R['Chest4'], 'R_head': R['Head'], 'head': smooth(P['Head'] / 100, rate, 10), 'source': 'andy', 'who': 'andy' + name.split('_')[0], 'name': name}
    rec['heel'] = rec['ankle'] - 0.25 * (rec['toe'] - rec['ankle']) * [1, 0, 1]
    rec['pelvis'] = rec['hip'].mean(0)
    return rec
