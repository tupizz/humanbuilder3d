/** Rule 7 on the learned run and the stop, the changes between movements included.
 *  node checks.ts <body> [learned|engine] [scene]   every check first has to catch a version broken on purpose: node checks.ts broken
 *  node checks.ts <body> piece <start|stop|halt> <number> <speed> ...   one recorded piece, bent on purpose to that speed */
import { LIMITS } from '../../src/body/joints.ts'
import { inverse, rotate, type Quat } from '../../src/body/quat.ts'
import { bone } from '../../src/body/skeleton.ts'
import { atEase } from '../../src/life/ease.ts'
import { intrusion } from '../../src/motion/analyse.ts'
import { sole, type Sole } from '../../src/motion/feet.ts'
import type { Command, Frame } from '../../src/motion/mover.ts'
import type { PersonPatch } from '../../src/person/person.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { CURVES, PIECES, someone } from './body.ts'
import { drawOf } from './learned.ts'
import { People } from './pieces.ts'
import { performer, type Moving } from './film.ts'

const WHO: Record<string, PersonPatch> = {
  man: { sex: 1, age: 30, fat: 0.2, height: 1.78 }, small: { sex: 0, age: 25, fat: 0.2, height: 1.5 }, tall: { sex: 1, age: 35, fat: 0.14, height: 2.0 },
  heavy: { sex: 1, age: 45, fat: 0.45, height: 1.72 }, old: { sex: 0, age: 75, fat: 0.33, height: 1.6 },
}
/** Script, and the stretches that are judged on their own, seconds. */
const SCENES: Record<string, { script: [number, Command][]; parts: Record<string, [number, number]> }> = {
  run: { script: [[0.3, { action: 'run' }], [5, { action: 'stop' }]], parts: { 'stand to run': [0.3, 2.5], run: [2.5, 5], 'run to stop': [5, 9] } },
  walk: { script: [[0.3, { action: 'walk' }], [5, { action: 'stop' }]], parts: { 'stand to walk': [0.3, 2.5], walk: [2.5, 5], 'walk to stand': [5, 8] } },
  go: { script: [[0.3, { action: 'walk' }], [4.2, { action: 'stop' }], [8.6, { action: 'walk' }]], parts: { 'first steps': [0.3, 3.2], 'a stop': [4.2, 8.6], 'walks on': [8.6, 11] } },
  'walk-turn': { script: [[0.3, { action: 'walk' }], [3, { action: 'turn', heading: Math.PI / 2 }]], parts: { 'walk, turning': [3, 7] } },
  gaits: { script: [[0.3, { action: 'walk' }], [3, { action: 'run' }], [7, { action: 'walk' }]], parts: { 'walk to run': [3, 5], 'run to walk': [7, 9] } },
  turn: { script: [[0.3, { action: 'run' }], [4, { action: 'turn', heading: Math.PI / 2 }]], parts: { 'run, turning': [4, 7] } },
}
/** Highest turning speed in the recordings (rules.py), degrees a second. The ankle of the run is the upper quarter: its markers glitch. */
const FASTEST = { hip: 667, knee: 882, ankle: 962, shoulder: 593, elbow: 498 }
const FASTEST_WALK = { hip: 296, knee: 461, ankle: 474, shoulder: 154, elbow: 229 }
const JOINTS = ['pelvis', 'spine_03', 'head', ...['l', 'r'].flatMap((s) => ['thigh', 'calf', 'foot', 'upperarm', 'lowerarm', 'hand'].map((n) => `${n}_${s}`))]
const SIDES = ['l', 'r'] as const, deg = Math.PI / 180

interface Tick { p: Vec3[]; q: Quat[]; soles: Record<'l' | 'r', Sole>; goal: Record<'l' | 'r', Vec3>; contact: { l: boolean; r: boolean }; angles: Frame['angles']; inside: number; ground: (x: number, z: number) => number }
type Body = ReturnType<typeof someone>

function record(kind: 'engine' | 'learned' | Moving, s: Body, script: [number, Command][], seconds: number, fps = 60): Tick[] {
  const m = typeof kind === 'string' ? performer(kind, s, 1) : kind, out: Tick[] = []
  let next = 0
  for (let i = 0; i < seconds * fps; i++) {
    while (next < script.length && script[next][0] <= i / fps + 1e-9) m.command(script[next++][1])
    const f = m.advance(1 / fps)
    out.push({ p: f.world.position.map((v) => [...v] as Vec3), q: f.world.rotation.map((v) => [...v] as Quat), soles: { l: sole(s.rig, f.world, 'l'), r: sole(s.rig, f.world, 'r') },
      goal: { l: [...f.feet.l.ankle], r: [...f.feet.r.ankle] }, contact: { ...f.contact }, angles: structuredClone(f.angles), inside: fps === 60 ? intrusion(s.rig, f).depth : 0, ground: (x, z) => m.ground(x, z) })
  }
  return out
}
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const unit = (a: Vec3): Vec3 => { const n = Math.hypot(...a); return [a[0] / n, a[1] / n, a[2] / n] }
const angle = (a: Vec3, b: Vec3) => { const u = unit(a), v = unit(b); return Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]))) / deg }

/** Each joint as directions in the frame of its parent (ball) or as the angle between its two bones (hinge). */
function joints(t: Tick): Record<string, Vec3 | number> {
  const at = (n: string) => t.p[bone(n)], out: Record<string, Vec3 | number> = {}
  for (const s of SIDES) {
    const thigh = sub(at(`calf_${s}`), at(`thigh_${s}`)), shin = sub(at(`foot_${s}`), at(`calf_${s}`)), upper = sub(at(`lowerarm_${s}`), at(`upperarm_${s}`)), fore = sub(at(`hand_${s}`), at(`lowerarm_${s}`))
    out[`hip_${s}`] = unit(rotate(inverse(t.q[bone('pelvis')]), thigh))
    out[`knee_${s}`] = angle(thigh, shin)
    out[`ankle_${s}`] = angle(shin, sub(t.soles[s].toe, t.soles[s].heel))
    out[`shoulder_${s}`] = unit(rotate(inverse(t.q[bone('spine_03')]), upper))
    out[`elbow_${s}`] = angle(upper, fore)
  }
  return out
}
const apart = (a: Vec3 | number, b: Vec3 | number) => (typeof a === 'number' ? Math.abs(a - (b as number)) : angle(a, b as Vec3))

function check(all: Tick[], from: number, to: number, fastest = FASTEST) {
  const a = Math.max(3, Math.round(from * 60)), b = Math.min(all.length - 1, Math.round(to * 60))
  let slide = 0, slideAt = '', sunk = 0, sunkAt = '', insideAt = '', snap = 0, snapAt = '', over = 0, overAt = '', flips = 0, flipAt = '', beyond = 0, beyondAt = '', same = 0, inside = 0, early = 0, away = 0
  const held: Record<string, Vec3> = {}, J = all.map(joints), leaving = { l: 0, r: 0 }
  for (let i = a; i < b; i++) {
    const t = all[i], when = (i / 60).toFixed(2)
    if (t.inside > inside) (inside = t.inside), (insideAt = when)
    for (const s of SIDES) {
      const gap = Math.hypot(...sub(t.p[bone(`foot_${s}`)], t.goal[s]))
      if (t.contact[s]) {
        away = Math.max(away, gap)
        leaving[s] = gap > 0.005 ? leaving[s] + 1 : 0
        early = Math.max(early, leaving[s])
      } else leaving[s] = 0
      for (const part of ['heel', 'ball', 'toe'] as const) {
        const q = t.soles[s][part], high = q[1] - t.ground(q[0], q[2]), key = s + part
        if (-high > sunk) (sunk = -high), (sunkAt = `${key} ${when}`)
        if (!t.contact[s] || high > 0.004) delete held[key]
        else if (!held[key]) held[key] = q
        else {
          const by = Math.hypot(q[0] - held[key][0], q[2] - held[key][2])
          if (by > slide) (slide = by), (slideAt = `${key} ${when}`)
        }
      }
    }
    let moved = 0
    for (const n of JOINTS) {
      const k = bone(n), [p0, p1, p2, p3] = [0, 1, 2, 3].map((d) => all[i - d].p[k])
      moved = Math.max(moved, Math.hypot(...sub(p0, p1)))
      const g = Math.hypot(...[0, 1, 2].map((c) => p0[c] - 3 * p1[c] + 3 * p2[c] - p3[c])) * 3600 / 9.81
      if (g > snap) (snap = g), (snapAt = `${n} ${when}`)
    }
    // the same pose twice while the body travels
    if (moved < 1e-4 && Math.hypot(...sub(all[i - 1].p[1], all[i - 2].p[1])) > 0.005) same++
    for (const [name, now] of Object.entries(J[i])) {
      const speed = apart(now, J[i - 1][name]) * 60, share = speed / fastest[name.split('_')[0] as keyof typeof FASTEST]
      if (share > over) (over = share), (overAt = `${name} ${when} ${speed.toFixed(0)}/s`)
      if (typeof now === 'number') {
        const v = [0, 1, 2].map((d) => (J[i - d][name] as number) - (J[i - d - 1][name] as number))
        // one frame against the way of the frames before and after it, faster than 60 degrees a second
        if (Math.min(...v.map(Math.abs)) > 1 && Math.sign(v[0]) === Math.sign(v[2]) && Math.sign(v[1]) !== Math.sign(v[0])) flips++, (flipAt = `${name} ${when}`)
      }
    }
    const inspect = (o: object | undefined, limits: Record<string, readonly [number, number]>, where: string) => {
      for (const [k, v] of Object.entries(o ?? {})) {
        if (!limits[k] || k === 'fist') continue
        const d = v / deg, out = Math.max(limits[k][0] - d, d - limits[k][1])
        if (out > beyond) (beyond = out), (beyondAt = `${where}.${k} ${when}`)
      }
    }
    for (const s of SIDES) inspect(t.angles[s]?.arm, LIMITS.arm as never, `arm_${s}`), inspect(t.angles[s]?.leg, LIMITS.leg as never, `leg_${s}`)
    inspect(t.angles.spine, LIMITS.spine as never, 'spine')
  }
  return { slide: slide * 1000, slideAt, sunk: sunk * 1000, sunkAt, insideAt, snap, snapAt, over, overAt, flips, flipAt, beyond, beyondAt, same, inside: inside * 1000, away: away * 1000, early: (early / 60) * 1000 }
}

/** The pose a whole cycle later against the first: place, speed and angle of the worst joint. At 240 a second, the length of the cycle found between ticks. */
function seam(all: Tick[], fps = 240) {
  const strikes: number[] = []
  for (let i = 1; i < all.length; i++) if (all[i].contact.l && !all[i - 1].contact.l) strikes.push(i)
  const at = (x: number): Tick => {
    const i = Math.floor(x), w = x - i, a = all[i], b = all[i + 1], m = (u: Vec3, v: Vec3): Vec3 => [0, 1, 2].map((c) => u[c] + (v[c] - u[c]) * w) as Vec3
    return { ...a, p: a.p.map((v, k) => m(v, b.p[k])), soles: Object.fromEntries(SIDES.map((s) => [s, { heel: m(a.soles[s].heel, b.soles[s].heel), ball: a.soles[s].ball, toe: m(a.soles[s].toe, b.soles[s].toe) }])) as Tick['soles'] }
  }
  const local = (t: Tick) => JOINTS.map((n) => { const v = sub(t.p[bone(n)], t.p[bone('pelvis')]); return n === 'pelvis' ? ([0, t.p[bone(n)][1], 0] as Vec3) : v })
  const speeds = (x: number) => { const a = at(x - 1).p, b = at(x + 1).p; return JOINTS.map((n) => sub(b[bone(n)], a[bone(n)]).map((v) => (v * fps) / 2) as Vec3) }
  let place = 0, speed = 0, turn = 0, period = 0, n = 0
  for (let k = 0; k + 1 < strikes.length && strikes[k + 1] + 30 < all.length; k++) {
    // away from the strike itself, so that the tick of the contact does not matter
    const x = strikes[k] + 20, first = local(at(x))
    let best = Infinity, y = 0
    for (let d = -6; d <= 6; d += 0.05) {
      const other = local(at(strikes[k + 1] + 20 + d)), off = other.reduce((a, v, j) => a + Math.hypot(...sub(v, first[j])) ** 2, 0)
      if (off < best) (best = off), (y = strikes[k + 1] + 20 + d)
    }
    const other = local(at(y)), s0 = speeds(x), s1 = speeds(y), j0 = joints(at(x)), j1 = joints(at(y))
    place = Math.max(place, ...other.map((v, j) => Math.hypot(...sub(v, first[j]))))
    speed = Math.max(speed, ...s0.map((v, j) => Math.hypot(...sub(v, s1[j]))))
    turn = Math.max(turn, ...Object.keys(j0).map((name) => apart(j0[name], j1[name])))
    period += (y - x) / fps
    n++
  }
  return { place: place * 1000, speed, turn, period: period / n, cycles: n }
}
const f = (v: number, d = 0) => v.toFixed(d)
const line = (c: ReturnType<typeof check>) => `slide ${f(c.slide)} mm${c.slide > 5 ? ` (${c.slideAt})` : ''} | sunk ${f(c.sunk)}${c.sunk > 3 ? ` (${c.sunkAt})` : ''} | inside ${f(c.inside)}${c.inside > 5 ? ` (${c.insideAt})` : ''} | snap ${f(c.snap)} g (${c.snapAt}) | speed ${f(c.over, 2)} x (${c.overAt}) | reversals ${c.flips} ${c.flipAt} | over a limit ${f(c.beyond, 1)} ${c.beyondAt} | same pose ${c.same} | leaves ${f(c.away)} mm, ${f(c.early)} ms early`

const [who = 'man', kind = 'learned'] = process.argv.slice(2)
if (who === 'broken') {
  const s = someone(WHO.man), script = SCENES.run.script, good = record('learned', s, script, 5), whole = check(good, 2.5, 4.9)
  console.log('whole      ', line(whole))
  const copy = () => good.map((t) => ({ ...t, p: t.p.map((v) => [...v] as Vec3), soles: structuredClone(t.soles), angles: structuredClone(t.angles), goal: structuredClone(t.goal) }))
  const shin = bone('foot_l'), hand = bone('hand_l'), i0 = 200
  const say = (name: string, ticks: Tick[], caught: (c: ReturnType<typeof check>) => boolean) => { const c = check(ticks, 2.5, 4.9); console.log(caught(c) ? 'caught ' : 'MISSED ', name.padEnd(28), line(c)) }
  let t = copy(); for (const x of t) for (const side of SIDES) for (const k of ['heel', 'ball', 'toe'] as const) x.soles[side][k][2] += 0.15 * (t.indexOf(x) / 60)
  say('loosened foot', t, (c) => c.slide > 10 && whole.slide <= 5)
  t = copy(); t[i0].p[hand][1] += 0.06
  say('hand jumps one frame', t, (c) => c.snap > 60 && whole.snap <= 60)
  t = copy(); t[i0].p[shin] = t[i0 + 4].p[shin]
  say('knee ahead one frame', t, (c) => c.over > 1.5 && whole.over <= 1.5)
  t = copy(); for (let k = 0; k < 40; k++) t[i0 + k].p[hand] = [...good[i0 + k + (k % 2 ? 3 : 0)].p[hand]] as Vec3
  say('elbow trembles', t, (c) => c.flips > whole.flips)
  t = copy(); t[i0].angles.l!.leg!.knee = -5 * deg
  say('knee bends the other way', t, (c) => c.beyond > 4 && whole.beyond < 0.5)
  t = copy(); t[i0] = t[i0 - 1]
  say('pose played twice', t, (c) => c.same > whole.same)
  t = copy(); for (let k = 0; k < t.length; k++) if (t[k].contact.l && !(t[k + 6] ?? t[k]).contact.l) t[k].p[shin][1] += 0.05
  say('foot leaves early', t, (c) => c.away > whole.away + 5 || c.early > whole.early)
  const fine = record('learned', s, [[0.3, { action: 'run' }]], 7.5, 240), w = seam(fine.slice(5 * 240))
  // a cycle cut short: every second stride begins with the elbow bent further
  const cut = fine.slice(5 * 240).map((x) => ({ ...x, p: x.p.map((v) => [...v] as Vec3) }))
  let count = 0; cut.forEach((x, k) => { if (k && x.contact.l && !cut[k - 1].contact.l) count++; if (count % 2) x.p[hand][1] += 0.03 })
  // a first step and a stop cut in hard: nothing of what the body did is carried over
  const cutIn = new People(s.rig, s.person, CURVES, PIECES, drawOf(1))
  ;(cutIn as unknown as { blend: (b: object) => object }).blend = (b) => b
  const go = SCENES.go.script.slice(0, 2), hard = check(record(cutIn, s, go, 7), 0.3, 7), soft = check(record('learned', s, go, 7), 0.3, 7)
  console.log(hard.snap > 60 && soft.snap <= 60 ? 'caught ' : 'MISSED ', 'change without blending'.padEnd(28), line(hard))
  const c = seam(cut); console.log(c.turn > 1 && w.turn <= 1 ? 'caught ' : 'MISSED ', 'cut cycle'.padEnd(28), 'whole', JSON.stringify(w), 'cut', JSON.stringify(c))
} else if (kind === 'piece') {
  const [sort, number, ...speeds] = process.argv.slice(4), s = someone(WHO[who])
  for (const speed of speeds.map(Number)) {
    const m = new People(s.rig, s.person, CURVES, PIECES, drawOf(1)), start = sort === 'start'
    const r = PIECES.pieces.filter((p: { kind: string }) => p.kind === sort)[+number], bend = speed / (r.froude * Math.sqrt(9.81 * m.gait.leg))
    m.only = { kind: sort as 'stop', piece: +number, bend }
    const script: [number, Command][] = start ? [[0.1, { action: 'walk', speed }]] : [[0, { action: sort === 'halt' ? 'run' : 'walk', speed }], [2.5, { action: 'stop' }]]
    const all = record(m, s, script, start ? 3.2 : 5.6)
    console.log(`${who.padEnd(6)}${sort} ${number} at ${speed} m/s, bend ${f(bend, 2)}`.padEnd(38), line(check(all, start ? 0.1 : 2.5, start ? 3.2 : 5.6, sort === 'halt' ? FASTEST : FASTEST_WALK)))
  }
} else {
  const only = process.argv[4]
  const s = someone(WHO[who])
  for (const [name, scene] of Object.entries(SCENES)) {
    if (only && name !== only) continue
    const end = Math.max(...Object.values(scene.parts).map((v) => v[1])), all = record(kind as 'learned', s, scene.script, end)
    for (const [part, [from, to]] of Object.entries(scene.parts)) console.log(`${who.padEnd(6)}${part.padEnd(14)}`, line(check(all, from, to, name.startsWith('walk') || name === 'go' ? FASTEST_WALK : FASTEST)))
  }
  if (kind === 'learned' && (!only || only === 'ease')) {
    // a stop ends in the very pose of atEase: how far the worst angle is from it, how fast the body still is
    const all = record('learned', s, SCENES.go.script.slice(0, 2), 9), last = all.at(-1)!, to = atEase(s.person), off: [number, string][] = []
    const compare = (a: object, b: object, where: string) => { for (const [k, v] of Object.entries(b)) if (typeof v === 'number') off.push([Math.abs(((a as Record<string, number>)[k] ?? 0) - v) / deg, `${where}.${k}`]); else compare((a as Record<string, object>)[k] ?? {}, v, `${where}.${k}`) }
    compare(last.angles, to, '')
    off.sort((a, b) => b[0] - a[0])
    console.log(`${who.padEnd(6)}${'against atEase'.padEnd(14)}  ${off.slice(0, 4).map(([v, n]) => `${n.slice(1)} ${f(v, 1)}`).join(', ')} degrees | moves ${f(Math.hypot(...sub(last.p[1], all.at(-2)!.p[1])) * 60000, 2)} mm/s`)
  }
  if (!only || only === 'seam') {
    const c = seam(record(kind as 'learned', s, [[0.3, { action: 'run' }]], 8, 240).slice(5 * 240))
    console.log(`${who.padEnd(6)}${'seam of run'.padEnd(14)} place ${f(c.place, 1)} mm | speed ${f(c.speed, 2)} m/s | turn ${f(c.turn, 2)} degrees | ${c.cycles} cycles of ${f(c.period, 3)} s`)
  }
}
