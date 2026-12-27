"""A stride in our own angles (src/body/joints.ts), whatever body and laboratory it comes from."""
import numpy as np

from people import smooth

N = 40          # samples of a stride
M = 13          # samples of a stance and of a swing
BODY = ['height', 'aside', 'ahead', 'tilt', 'list', 'turn', 'flex', 'side', 'twist', 'look', 'roll', 'face', 'armFlex', 'armAbd', 'armRot', 'elbow']
FOOT = ['stancePitch', 'swingPitch', 'swingThigh', 'swingKnee', 'swingAside']
SCALE = ['time', 'stance', 'width', 'toeOut', 'step']
G = 9.81


def pelvis_angles(R):
    return np.arctan2(-R[:, 1, 2], R[:, 1, 1]), np.arcsin(np.clip(R[:, 1, 0], -1, 1)), np.arctan2(-R[:, 2, 0], R[:, 0, 0])


def trunk_angles(R):
    """flex, side, twist"""
    return np.arcsin(np.clip(-R[:, 1, 2], -1, 1)), -np.arctan2(R[:, 1, 0], R[:, 1, 1]), np.arctan2(R[:, 0, 2], R[:, 2, 2])


def about_x(a):
    return np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])


def arm_angles(chest, shoulder, elbow, wrist, sign):
    """flex, abd, rot, elbow of one arm against the chest"""
    into = lambda v: np.einsum('fji,fj->fi', chest, v / np.linalg.norm(v, axis=1, keepdims=True))
    u, w = into(elbow - shoulder), into(wrist - elbow)
    flex, a = np.arctan2(u[:, 2], -u[:, 1]), np.arcsin(np.clip(u[:, 0], -1, 1))
    # take the raise back: Rz(-a) Rx(flex)
    c, s = np.cos(flex), np.sin(flex)
    y, z = c * w[:, 1] - s * w[:, 2], s * w[:, 1] + c * w[:, 2]
    c, s = np.cos(a), np.sin(a)
    x, y = c * w[:, 0] + s * y, -s * w[:, 0] + c * y
    bend = np.arccos(np.clip(-y, -1, 1))
    # a nearly straight elbow says nothing about the turn of the arm
    sure = np.sin(bend) ** 2 + 1e-4
    turn = np.arctan2(np.convolve(x * sure, np.ones(9), 'same'), np.convolve(z * sure, np.ones(9), 'same'))
    return flex, sign * a, -sign * turn, bend


def angles(rec, zero):
    """All body angles of a recording. `zero` takes away what the laboratory reads on somebody standing upright."""
    pelvis, chest, head = rec['R_pelvis'] @ about_x(-zero['tilt']), rec['R_chest'] @ about_x(-zero['chest']), rec['R_head'] @ about_x(-zero['head'])
    tilt, lst, turn = pelvis_angles(pelvis)
    flex, side, twist = trunk_angles(np.einsum('fji,fjk->fik', pelvis, chest))
    look, roll, face = trunk_angles(head)
    arms = [arm_angles(chest, rec['shoulder'][s], rec['elbow'][s], rec['wrist'][s], 1 - 2 * s) for s in range(2)]
    return dict(tilt=tilt, list=lst, turn=turn, flex=flex, side=side, twist=twist, look=look, roll=roll, face=face, arms=arms)


def zero_of(recs):
    """Mean forward lean that a set of standing or walking recordings shows for pelvis, chest and head."""
    lean = lambda R: np.arctan2(-R[:, 1, 2], R[:, 1, 1]).mean()
    return {k: float(np.mean([lean(r[n]) for r in recs])) for k, n in (('tilt', 'R_pelvis'), ('chest', 'R_chest'), ('head', 'R_head'))}


def resample(a, t0, t1, n):
    t = np.linspace(t0, t1, n)
    return np.interp(t, np.arange(len(a)), a) if a.ndim == 1 else np.stack([np.interp(t, np.arange(len(a)), a[:, k]) for k in range(a.shape[1])], -1)


def leg_length(rec):
    return float(np.mean([np.linalg.norm(rec['hip'][s] - rec['knee'][s], axis=1).mean() + np.linalg.norm(rec['knee'][s] - rec['ankle'][s], axis=1).mean() for s in range(2)]))


def on_floor(rec, high=0.035, slow=0.9):
    """For recordings without a force plate: a foot is down while heel or toe is low and slow."""
    out = []
    for s in range(2):
        down = np.zeros(len(rec['pelvis']), bool)
        for part in ('heel', 'toe'):
            p = rec[part][s]
            v = np.linalg.norm(np.gradient(p, axis=0), axis=1) * rec['rate']
            down |= (p[:, 1] < np.percentile(p[:, 1], 5) + high) & (v < slow)
        # holes and blips shorter than 60 ms are noise
        n = max(1, int(0.06 * rec['rate']))
        for value in (True, False):
            edge = np.flatnonzero(np.diff(np.concatenate([[not value], down == value, [not value]]).astype(int)))
            for a, b in zip(edge[::2], edge[1::2]):
                if b - a < n and a > 0 and b < len(down):
                    down[a:b] = not value
        out.append(down)
    return out


def contacts(rec, high=0.035, slow=0.9):
    out = {'strikes': [], 'offs': []}
    for down in on_floor(rec, high, slow):
        d = np.diff(down.astype(int))
        out['strikes'].append([(i + 1) / rec['rate'] for i in np.flatnonzero(d == 1)])
        out['offs'].append([(i + 1) / rec['rate'] for i in np.flatnonzero(d == -1)])
    return out


def strides(rec, zero):
    """Every whole stride of both sides, each written as if the leading leg were the left one."""
    rate, L, a = rec['rate'], leg_length(rec), angles(rec, zero)
    out = []
    for s in range(2):
        g, o = 1 - 2 * s, 1 - s
        for t0, t1 in zip(rec['strikes'][s][:-1], rec['strikes'][s][1:]):
            off = [t for t in rec['offs'][s] if t0 < t < t1]
            if len(off) != 1 or not 0.4 < t1 - t0 < 2.2:
                continue
            i0, i1, io = t0 * rate, t1 * rate, off[0] * rate
            if i1 > len(rec['pelvis']) - 1:
                continue
            cut = lambda v: resample(v, i0, i1, N + 1)
            p = cut(rec['pelvis'])
            line = p[0] + (p[-1] - p[0]) * np.linspace(0, 1, N + 1)[:, None]
            speed = np.hypot(*(p[-1] - p[0])[[0, 2]]) / (t1 - t0)
            lead, trail = rec['ankle'][s], rec['ankle'][o]
            mid = resample(lead, i0 + 0.25 * (io - i0), i0 + 0.6 * (io - i0), 7).mean(0)
            # the floor under the flat foot is where the ankle rests less its own height, which the body model adds back
            c = {'height': (p[:, 1] - mid[1]) / L, 'aside': g * (p - line)[:, 0] / L, 'ahead': (p - line)[:, 2] / L}
            c['aside'] -= c['aside'][:-1].mean()
            c['ahead'] -= c['ahead'][:-1].mean()
            for k in ('tilt', 'flex', 'look'):
                c[k] = cut(a[k])
            for k in ('list', 'turn', 'side', 'twist', 'roll', 'face'):
                c[k] = g * cut(np.unwrap(a[k]))
            for k, v in zip(('armFlex', 'armAbd', 'armRot', 'elbow'), a['arms'][s]):
                c[k] = cut(v)
            body = np.stack([c[k] for k in BODY])
            # a stride ends as it began
            body -= (body[:, -1:] - body[:, :1]) * (np.linspace(0, 1, N + 1) - 0.5)
            sole = rec['toe'][s] - rec['heel'][s]
            # along the way of travel, so that a foot swung up behind may point past straight down
            pitch = np.arctan2(sole[:, 1], sole[:, 2])
            pitch = np.where(pitch > 2, pitch - 2 * np.pi, pitch)
            pitch = pitch - resample(pitch, i0 + 0.3 * (io - i0), i0 + 0.5 * (io - i0), 5).mean()
            w = resample(lead, io, i1, M)
            u = (w - w[0]) / L
            total = u[-1, 2]
            if total < 0.15:
                continue
            # the returning leg hangs from the hip: its thigh from the vertical and the bend of its knee, seen from the side
            lean = lambda a, b: np.arctan2(b[:, 2] - a[:, 2], a[:, 1] - b[:, 1])
            thigh, shin = lean(rec['hip'][s], rec['knee'][s]), lean(rec['knee'][s], lead)
            swing = [resample(thigh, io, i1, M), resample(thigh - shin, io, i1, M), g * (u[:, 0] - u[-1, 0] * np.linspace(0, 1, M))]
            foot = np.stack([resample(pitch, i0, io, M), resample(pitch, io, i1, M), *swing])
            across = g * (mid[0] - np.interp(0.5 * (i0 + i1), np.arange(len(trail)), trail[:, 0])) / 2 / L
            toe_out = g * np.arctan2(*resample(sole, i0 + 0.3 * (io - i0), i0 + 0.5 * (io - i0), 5).mean(0)[[0, 2]])
            hand = None
            if rec.get('hand') is not None:
                into = lambda v: np.einsum('fji,fj->fi', rec['R_chest'], v)
                angle = lambda v: np.arctan2(v[:, 2], -v[:, 1])
                forearm = rec['wrist'][s] - rec['elbow'][s]
                hand = cut(np.unwrap(angle(into(rec['hand'][s] - rec['wrist'][s])) - angle(into(forearm))))
                hand = (hand - (hand[-1] - hand[0]) * np.linspace(0, 1, N + 1))[:-1]
            out.append({'hand': hand, 'who': rec['who'], 'side': s, 'speed': speed / np.sqrt(G * L), 'L': L, 'body': body[:, :-1], 'foot': foot,
                        'scale': np.array([(t1 - t0) * np.sqrt(G / L), (off[0] - t0) / (t1 - t0), across, toe_out, speed * (t1 - t0) / 2 / L])})
    return out
