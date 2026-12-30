/** node tools/clothes/clay.ts <out.png> <people> <poses> <views> [size] [focus] : dressed people in clay. */
import { bone } from '../../src/body/skeleton.ts'
import { skin, skinMatrices } from '../../src/body/pose.ts'
import type { Angles } from '../../src/body/joints.ts'
import { grounded, POSES } from '../../src/body/poses.ts'
import { here, record } from '../../src/motion/analyse.ts'
import { usual } from '../../src/clothes/usual.ts'
import { createRig } from '../../src/motion/solver.ts'
import { learning, moving } from '../../src/clothes/moves.ts'
import { creased, cutOut, MIDDLE, outfit, wearing } from '../../src/clothes/outfit.ts'
import { smooth, type Garment } from '../../src/clothes/drape.ts'
import { breakAt, foldAt, seamAt, shareAt, type Folds, type Live } from '../../src/clothes/relief.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { vertexNormals } from '../../src/person/part.ts'
import { createPerson } from '../../src/person/person.ts'
import { fromQuery } from '../../src/person/url.ts'
import { writePng } from '../preview/png.ts'
import { render, type Picture } from '../preview/raster.ts'
import { sheet } from '../preview/sheet.ts'
import { clay, DATA, figure } from '../preview/subjects/learned.ts'
import { fold } from '../../src/body/folds.ts'
import { relax, relaxed } from '../../src/body/relax.ts'
import { FOLDS } from '../preview/subjects/learned.ts'
import { forward } from '../../src/body/pose.ts'
export const PEOPLE: Record<string, string> = { lean: 's=1&sx=1&a=28&h=1.78&f=0.1&m=21', average: 's=1&sx=0&a=30&h=1.63&f=0.29&m=17', heavy: 's=1&sx=1&a=45&h=1.72&f=0.38&m=22', heavywoman: 's=16&sx=0&a=65&h=1.62&f=0.44&m=18.5&fp=0.35', standard: 's=1', muscular: 's=15&sx=1&a=35&h=1.74&f=0.13&m=24&p.shoulders=1.5' }
const r = Math.PI / 180
/** the longest moment of a walking step */
const step: Angles = { l: { leg: { flex: 27 * r, knee: 6 * r }, arm: { flex: -20 * r, abd: 8 * r, elbow: 12 * r } }, r: { leg: { flex: -16 * r, knee: 18 * r, dorsi: 6 * r }, arm: { flex: 18 * r, abd: 8 * r, elbow: 22 * r } } }
/** both arms this many degrees up to the side, the palms turning ahead on the way */
const aside = (deg: number): Angles => { const arm = { abd: deg * r, rot: -Math.min(45, deg / 2) * r, elbow: 8 * r }; return { l: { arm }, r: { arm } } }
/** the crouches of a figure, recorded once */
const films = new WeakMap<object, Map<string, ReturnType<typeof record>>>()
/** the pose at rest, how the engine lets somebody stand, the bottom of a crouch and nine moments on the way there, five moments of one walking stride, of a run, and a stair up and down, from the engine itself */
function filmed(f: ReturnType<typeof figure>, name: string) {
  const own = films.get(f) ?? new Map<string, ReturnType<typeof record>>()
  films.set(f, own)
  if (name === 'ease') return usual(f.measures, f.person, here, [[1, { action: 'stop' }]]).at(-1)!
  if (name === 'rest') return { rotations: f.rest.map(() => [0, 0, 0, 1] as [number, number, number, number]), translation: [0, 0, 0] as [number, number, number] }
  const low = /^(crouch|lower)(\d+)$/.exec(name)
  if (low) {
    // `crouch65` is 65 hundredths of the way down, `lower0` to `lower9` go as far as they can
    const [, kind, at] = low, depth = kind === 'lower' ? 1 : Number(at) / 100, film = own.get(`crouch${depth}`) ?? record(createRig(f.measures), f.person, [{ at: 0, command: { action: 'crouch', depth } }], 5, 30), high = (i: number) => film[i].frame.world.position[bone('pelvis')][1]
    own.set(`crouch${depth}`, film)
    const bottom = film.reduce((least, _, i) => (high(i) < high(least) ? i : least), 0), start = film.findLastIndex((_, i) => i < bottom && high(i) > high(0) - 0.01), { pose } = film[kind === 'lower' ? Math.round(start + ((bottom - start) * Number(at)) / 9) : bottom].frame
    return { ...pose, translation: [0, pose.translation[1], 0] as [number, number, number] }
  }
  const [, kind, at] = /^(walk|run|up|down)(\d)$/.exec(name)!, command = kind === 'walk' || kind === 'run' ? { action: kind } as const : { action: 'stairs', direction: kind as 'up' | 'down' } as const
  const film = record(createRig(f.measures), f.person, [{ at: 0, command }], 4, 30), from = film.findIndex((m, i) => i > 60 && m.frame.phase.l < film[i - 1].frame.phase.l), next = film.findIndex((m, i) => i > from && m.frame.phase.l < film[i - 1].frame.phase.l)
  const { pose } = film[Math.round(from + ((next < 0 ? film.length - 1 : next) - from) * Number(at) / 5)].frame
  return { ...pose, translation: [0, pose.translation[1], 0] as [number, number, number] }
}
/** The relief of a garment as the shader has it: its slope over the rest shape, carried to where the triangle now lies. */
function relief(g: Garment, posed: Float32Array, live: Live, folds?: Folds, ankle?: [number, number, number]) {
  const height = (p: Vec3, edge: number, trunk: number) => {
    const share = shareAt(p, folds?.axis ?? 0, live), [pit, waist] = folds ? foldAt(folds, p) : [0, 0]
    return (pit * share[0] + waist * share[1]) * trunk + (ankle ? breakAt(p, ...ankle) * share[2] : 0) + seamAt(edge)
  }
  return (normal: Float32Array, at: number, tri: [number, number, number], w: [number, number, number]) => {
    if (tri[0] >= g.outer || tri[1] >= g.outer || tri[2] >= g.outer) return
    const mix = (a: Float32Array, size: number, k: number) => a[tri[0] * size + k] * w[0] + a[tri[1] * size + k] * w[1] + a[tri[2] * size + k] * w[2]
    const [A, B, C] = tri, e1 = [0, 1, 2].map((k) => posed[B * 3 + k] - posed[A * 3 + k]), e2 = [0, 1, 2].map((k) => posed[C * 3 + k] - posed[A * 3 + k])
    const rest = [0, 1, 2].map((k) => mix(g.positions, 3, k)) as Vec3, edge = mix(g.fromEdge, 1, 0), trunk = 1 - smooth(0.1, 0.5, mix(g.arm, 1, 0)), d = 0.02
    const h = height(rest, edge, trunk), step = (v: number) => (height([0, 1, 2].map((k) => rest[k] + d * (g.positions[v * 3 + k] - g.positions[A * 3 + k])) as Vec3, edge + d * (g.fromEdge[v] - g.fromEdge[A]), trunk) - h) / d
    const s1 = step(B), s2 = step(C), a = e1[0] ** 2 + e1[1] ** 2 + e1[2] ** 2, b = e1[0] * e2[0] + e1[1] * e2[1] + e1[2] * e2[2], c = e2[0] ** 2 + e2[1] ** 2 + e2[2] ** 2, D = a * c - b * b || 1, u = (s1 * c - s2 * b) / D, v = (s2 * a - s1 * b) / D, l = Math.hypot(normal[at], normal[at + 1], normal[at + 2])
    for (let k = 0; k < 3; k++) normal[at + k] = normal[at + k] / l - e1[k] * u - e2[k] * v
  }
}
export type Dressed = ReturnType<typeof dress>
const middle = figure(createPerson(1, MIDDLE))
const cut = cutOut(middle.joined, middle.measures, !!process.env.SPORT)
export function dress(query: string) {
  const f = figure(fromQuery(query)), started = performance.now(), worn = outfit(cut, f.joined, f.measures), ms = performance.now() - started, live = new Float32Array(f.joined.positions.length), area = relaxed(f.joined.positions, f.joined.indices, f.rest, f.body.scale), fit = wearing(worn, f.joined)
  let known: ReturnType<typeof learn> | undefined
  /** what the page lets the clothes learn */
  const learn = () => { const steps = learning(worn, f.joined, f.measures, FOLDS, f.body.scale, usual(f.measures, f.person, here)); for (;;) { const { done, value } = steps.next(); if (done) return value } }, learnt = () => (known ??= learn())
  return { ...worn, f, ms, learnt, pose(name: string) {
    const up = /^arms(\d+)$/.exec(name), held = up ? aside(+up[1]) : { ...POSES, step }[name], at = held ? grounded(f.measures, held) : filmed(f, name), world = forward(f.rest, at), m = skinMatrices(f.rest, world)
    fold(FOLDS, world, f.body.scale, live)
    relax(area, f.joined.positions, f.joined.skinIndex, f.joined.skinWeight, m, live)
    const bare = skin(f.joined.positions.map((v, i) => v + live[i]), f.joined.skinIndex, f.joined.skinWeight, m)
    if (process.env.LEARNT) {
      const u = new Float32Array(learnt().mean.length), first = worn.shirt.positions.length
      moving(learnt())(at, u)
      return { bare, shirt: skin(u.subarray(0, first), worn.shirt.skinIndex, worn.shirt.skinWeight, m), trousers: skin(u.subarray(first), worn.trousers.skinIndex, worn.trousers.skinWeight, m), folds: creased(world.position as Vec3[]), world }
    }
    return { bare, folds: creased(world.position as Vec3[]), ...fit(bare, vertexNormals(bare, DATA.worn.indices), live, m, world), world }
  } }
}
if (process.argv[1].endsWith('clay.ts')) {
  const [out, who, poses, views, size = '360x620', focus] = process.argv.slice(2), [width, height] = size.split('x').map(Number), rows: Picture[][] = []
  for (const name of who.split(',')) { const d = dress(PEOPLE[name] ?? name); console.log(name, 'drape ms', d.ms.toFixed(0), 'triangles', d.shirt.indices.length / 3)
    const row: Picture[] = []
    for (const pose of poses.split(',')) { const q = d.pose(pose), normals = vertexNormals(q.shirt, d.shirt.indices), white = Float32Array.from(q.shirt, (_, i) => (d.shirt.band[(i / 3) | 0] ? 0.42 : 0.5))
      const seen = clay(q.bare).map((m) => m), hide = new Set<string>(); d.hidden.forEach((h, t) => h && hide.add(DATA.worn.indices.subarray(t * 3, t * 3 + 3).join()))
      const painted = !!process.env.PAINTED
      if (painted) for (const m of seen) { if (m.colors && Math.abs(m.colors[0] - 0.4) < 0.01) m.colors = m.colors.map(() => 0.5); if (m.colors && Math.abs(m.colors[0] - 0.09) < 0.001) m.colors = m.colors.map((_, i) => [0.2, 0.23, 0.3][i % 3]) }
      else for (const m of seen) { const keep: number[] = []; for (let t = 0; t < m.indices.length; t += 3) if (!hide.has(m.indices.subarray(t, t + 3).join())) keep.push(m.indices[t], m.indices[t + 1], m.indices[t + 2]); m.indices = Uint32Array.from(keep)
        // the painted shirt is skin again
        if (m.colors && (Math.abs(m.colors[0] - 0.4) < 0.01 || Math.abs(m.colors[0] - 0.09) < 0.001)) m.colors = Float32Array.from(m.colors, (_, i) => [0.52, 0.47, 0.43][i % 3]) }
      const spine = q.world.position[bone(focus === 'shoulder' ? 'upperarm_r' : focus === 'hem' || focus === 'waist' || focus === 'fork' ? 'pelvis' : focus === 'neck' || focus === 'collar' ? 'neck_01' : focus === 'foot' ? 'foot_l' : focus === 'knee' ? 'calf_l' : 'spine_03')], span = { neck: 0.24, collar: 0.13, foot: 0.4, shoulder: 0.5, hem: 0.5, waist: 0.42, all: 1.95, legs: 1.15, fork: 0.42, knee: 0.42 }[focus!] ?? (pose === 'armsUp' ? 1.15 : 0.95)
      for (const v of views.split(',')) row.push(render(painted ? seen : [...seen, { positions: q.shirt, normals, indices: d.shirt.indices, colors: white, edges: new Uint32Array(), bend: relief(d.shirt, q.shirt, q.folds, d.shirt.folds) }, { positions: q.trousers, normals: vertexNormals(q.trousers, d.trousers.indices), indices: d.worn, colors: Float32Array.from(q.trousers, (_, i) => [0.2, 0.23, 0.3][i % 3]), edges: new Uint32Array(), bend: relief(d.trousers, q.trousers, q.folds, undefined, d.ankle) }], { azimuth: Number(v), elevation: focus === 'collar' ? 35 : 4, target: [spine[0] + (focus === 'collar' ? 0.05 : 0), focus === 'all' ? 0.9 : focus === 'legs' ? 0.5 : focus === 'fork' ? spine[1] - 0.15 : focus === 'knee' ? spine[1] : focus === 'collar' ? spine[1] + 0.05 : spine[1] - (focus ? 0 : 0.12), spine[2]], span }, { width, height, floor: false })) }
    rows.push(row) }
  const s = sheet(rows); writePng(out, s.width, s.height, s.rgb)
}
