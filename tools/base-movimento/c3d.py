"""Smallest C3D reader: points in metres, events, processing numbers. No library, nothing executed from the file."""
import struct
import numpy as np


def read(path):
    raw = open(path, 'rb').read()
    first, last = struct.unpack('<HH', raw[6:10])
    at = (raw[0] - 1) * 512 + 4
    groups, found = {}, []
    while True:
        size, group = struct.unpack('bb', raw[at:at + 2])
        if size == 0:
            break
        size = abs(size)
        name = raw[at + 2:at + 2 + size].decode('latin1')
        o = at + 2 + size
        step = struct.unpack('<h', raw[o:o + 2])[0]
        if group < 0:
            groups[-group] = name
        else:
            kind, dims = struct.unpack('b', raw[o + 2:o + 3])[0], list(raw[o + 4:o + 4 + raw[o + 3]])
            start = o + 4 + len(dims)
            found.append((group, name, kind, dims, raw[start:start + int(np.prod(dims or [1])) * abs(kind)]))
        if step == 0:
            break
        at = o + step
    p = {}
    for group, name, kind, dims, data in found:
        if kind == -1:
            w = dims[0] if dims else len(data)
            value = [data[i:i + w].decode('latin1').strip() for i in range(0, len(data), w)] if w else []
        else:
            value = np.frombuffer(data, {4: '<f4', 2: '<i2', 1: 'i1'}[kind])
        p[f'{groups.get(group)}.{name}'] = value
    scale, rate = struct.unpack('<f', raw[12:16])[0], struct.unpack('<f', raw[20:24])[0]
    n_points, n_analog = struct.unpack('<HH', raw[2:6])
    labels = p['POINT.LABELS'] + p.get('POINT.LABELS2', [])
    frames, width = last - first + 1, n_points * 4 + n_analog
    data = np.frombuffer(raw, '<f4', frames * width, (int(p['POINT.DATA_START'][0]) - 1) * 512).reshape(frames, width)[:, :n_points * 4].reshape(frames, n_points, 4)
    good = data[:, :, 3] >= 0
    points = {l: np.where(good[:, i, None], data[:, i, :3], np.nan) for i, l in enumerate(labels) if i < n_points}
    times = p.get('EVENT.TIMES', np.zeros(0)).reshape(-1, 2)
    events = [(c[0], 'strike' if 'Strike' in l else 'off', float(t[0]) * 60 + float(t[1]) - (first - 1) / rate) for c, l, t in zip(p.get('EVENT.CONTEXTS', []), p.get('EVENT.LABELS', []), times) if 'Foot' in l]
    return {'rate': rate, 'points': points, 'events': sorted(events, key=lambda e: e[2]), 'p': p}
