"""
Writes src/motion/studies.ts from the public data sets, as numbers only: means and spreads between people.

    uv run --with numpy --with scipy --with h5py python -I tools/gait-data.py <folder>

The folder holds what docs/SOURCES.md names:
  fukuchi.d/RBDSnnnprocessed.txt and RBDSnnnrunT{25,35}forces.txt
  schreiber.x/SubjectN.mat
  reznick.d/Normalized.mat
"""
import glob, json, os, re, sys
import numpy as np
import h5py
import scipy.io as sio

folder = sys.argv[1]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'motion', 'studies.ts')
POINTS = 41
grid = np.linspace(0, 1, POINTS)


def resample(a):
    a = np.asarray(a, float)
    return np.interp(grid, np.linspace(0, 1, len(a)), a)


def pack(people, extra):
    """people: list of dicts joint -> curve, one per person"""
    entry = dict(extra, people=len(people))
    for joint in ('thigh', 'knee', 'ankle'):
        stack = np.array([p[joint] for p in people])
        entry[joint] = [round(float(v), 1) for v in stack.mean(0)]
        entry[joint + 'Sd'] = [round(float(v), 1) for v in stack.std(0, ddof=1)]
    return entry


def stat(values, digits=3):
    return [round(float(np.mean(values)), digits), round(float(np.std(values, ddof=1)), digits)]


# Running, Fukuchi et al. 2017. The processed files have no pelvis, so the thigh is counted with the tilt the
# same laboratory read in walking (10 degrees): an assumption of ours.
running = {}
for code, speed in (('25', 2.5), ('35', 3.5)):
    people, contact, period, travel = [], [], [], []
    for path in sorted(glob.glob(os.path.join(folder, 'fukuchi.d', 'RBDS*processed.txt'))):
        with open(path) as f:
            names = f.readline().split()
            rows = [line.split() for line in f]
        def column(name):
            i = names.index(name)
            return np.array([float(r[i]) for r in rows if len(r) == len(names)])
        if 'RhipAngZ' + code not in names:
            continue
        hip, knee, ankle = column('RhipAngZ' + code), column('RkneeAngZ' + code), column('RankleAngZ' + code)
        if len(hip) < 50 or not np.isfinite(hip + knee + ankle).all():
            continue
        forces = path.replace('processed.txt', 'runT%sforces.txt' % code)
        if not os.path.exists(forces):
            continue
        data = np.genfromtxt(forces, delimiter='\t', skip_header=1)
        fy, rate = data[:, 2], 300.0
        on = fy > 50
        starts = np.where(~on[:-1] & on[1:])[0] + 1
        ends = np.where(on[:-1] & ~on[1:])[0] + 1
        if len(starts) < 10:
            continue
        tc = [(ends[ends > s][0] - s) / rate for s in starts if (ends > s).any()]
        steps = np.diff(starts) / rate
        keep = (steps > 0.2) & (steps < 0.6)
        contact.append(float(np.median(tc)))
        period.append(float(2 * np.median(steps[keep])))
        # vertical travel of the centre of mass, from the force integrated twice over each step
        mass = fy[starts[0]:starts[-1]].mean() / 9.81
        heights = []
        for a, b in zip(starts[:-1], starts[1:]):
            acc = fy[a:b] / mass - 9.81
            acc -= acc.mean()
            v = np.cumsum(acc) / rate
            v -= v.mean()
            y = np.cumsum(v) / rate
            heights.append(y.max() - y.min())
        travel.append(float(np.median(heights)))
        people.append({'thigh': resample(hip) - 10, 'knee': resample(knee), 'ankle': resample(ankle)})
    running[str(speed)] = pack(people, {'speed': speed, 'contact': stat(contact), 'period': stat(period), 'travel': stat(travel)})


# Walking and one 18 cm step, Schreiber and Moissenet 2019.
def schreiber():
    for path in sorted(glob.glob(os.path.join(folder, 'schreiber.x', 'Subject*.mat'))):
        s = sio.loadmat(path, squeeze_me=True, struct_as_record=False)['s']
        yield s, [t for t in np.atleast_1d(s.Data)]


stairs = []
walkers = []
step_trials = {'StepUp': [], 'StepDown': []}
for s, trials in schreiber():
    names = [n.strip() for n in s.AngVarName]
    row = lambda t, n: np.asarray(t.Ang[names.index(n)], float)
    kinds = {}
    for t in trials:
        kinds.setdefault(t.Task.strip(), []).append(t)
    for kind, bucket in step_trials.items():
        curves = []
        for t in kinds.get(kind, []):
            curves.append({'thigh': resample(row(t, 'HipFlx') - row(t, 'PelvisFlx')), 'knee': resample(row(t, 'KneeFlx')), 'ankle': resample(row(t, 'AnkleFlx'))})
        curves = [c for c in curves if np.isfinite(c['knee']).all() and np.isfinite(c['thigh']).all() and np.isfinite(c['ankle']).all()]
        if curves:
            bucket.append(({k: np.mean([c[k] for c in curves], 0) for k in curves[0]}, float(np.mean([120 / t.cadence for t in kinds[kind]]))))
    height, weight = float(s.BH), float(s.BM)
    height = height / 100 if height > 3 else height
    for t in kinds.get('Walking', []):
        com = np.asarray(t.Com, float)
        # millimetres in the files: x forward, then vertical, then across
        rise = [float(np.ptp(com[i])) / 1000 for i in range(3)]
        walkers.append({'age': int(s.Age), 'height': height, 'mass': weight, 'speed': float(t.speed), 'stride': float(t.strideLength), 'width': float(t.stepWidth), 'com': rise})

for kind, direction in (('StepUp', 'up'), ('StepDown', 'down')):
    people = [p for p, _ in step_trials[kind]]
    stairs.append(pack(people, {'direction': direction, 'riser': 0.18, 'source': 'schreiber', 'period': stat([v for _, v in step_trials[kind]])}))

# Stairs at three inclines, Reznick et al. 2021: the second stride on the stairs is the steady one.
RISERS = {'25': 0.12, '30': 0.146, '35': 0.162}
with h5py.File(os.path.join(folder, 'reznick.d', 'Normalized.mat'), 'r') as f:
    for incline, riser in RISERS.items():
        for direction, prefix in (('up', 'i'), ('down', 'in')):
            people, periods = [], []
            for name, subject in f['Normalized'].items():
                group = subject['Stair']['s2'].get(prefix + incline)
                if group is None:
                    continue
                angles = group['jointAngles']
                sagittal = lambda n: np.atleast_3d(angles[n][()]) if angles[n].ndim == 2 else angles[n][()]
                def mean(n):
                    a = angles[n][()]
                    a = a[None] if a.ndim == 2 else a
                    return np.nanmean(a[:, 0, :], 0)
                pelvis, hip, knee, ankle = (mean(n) for n in ('PelvisAngles', 'HipAngles', 'KneeAngles', 'AnkleAngles'))
                curve = {'thigh': resample(hip - pelvis), 'knee': resample(knee), 'ankle': resample(ankle)}
                if all(np.isfinite(v).all() for v in curve.values()):
                    people.append(curve)
                    periods.append(float(np.median(group['events']['StrideDetails'][()][2])) / 100)
            stairs.append(pack(people, {'direction': direction, 'riser': riser, 'source': 'reznick', 'period': stat(periods)}))

# Walking travel of the centre of mass and stride against leg and speed, young and old.
def group(low, high):
    rows = [w for w in walkers if low <= w['age'] <= high and 0.2 < w['speed'] < 2.5]
    return rows

bands = []
for low, high in ((0.7, 1.05), (1.05, 1.45), (1.45, 1.85)):
    rows = [w for w in group(18, 90) if low <= w['speed'] < high]
    bands.append({'speed': stat([w['speed'] for w in rows], 2), 'strideOverHeight': stat([w['stride'] / w['height'] for w in rows]), 'comRise': stat([w['com'][1] for w in rows if np.isfinite(w['com'][1])], 4), 'width': stat([w['width'] for w in rows]), 'trials': len(rows)})

ages = []
for low, high in ((18, 35), (55, 90)):
    rows = group(low, high)
    people = sorted({(w['age'], w['height'], w['mass']) for w in rows})
    ages.append({'ages': [low, high], 'people': len(people), 'speed': stat([w['speed'] for w in rows], 2), 'strideOverHeight': stat([w['stride'] / w['height'] for w in rows])})

with open(out, 'w') as f:
    f.write('/**\n * Generated by tools/gait-data.py from public data sets; do not edit by hand. Sources and licences in\n * docs/SOURCES.md. Angles in degrees over one stride from foot contact, %d points; thigh is measured from the\n * vertical (hip flexion less pelvic tilt), flexion and dorsiflexion positive.\n */\n' % POINTS)
    for name, value in (('RUNNING', running), ('STAIRS', stairs), ('WALKING_BANDS', bands), ('WALKING_AGES', ages)):
        f.write('export const %s = %s\n' % (name, json.dumps(value, separators=(',', ':'))))
print('wrote', out)
for k, v in running.items():
    print('run', k, v['people'], 'contact', v['contact'], 'period', v['period'], 'travel', v['travel'])
for v in stairs:
    print('stair', v['source'], v['direction'], v['riser'], v['people'], v.get('period'), 'knee', v['knee'][::4])
for b in bands:
    print(b)
for a in ages:
    print(a)
