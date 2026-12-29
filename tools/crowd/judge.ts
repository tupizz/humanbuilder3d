/** Holds the clips of people against the rules of the near engine, as a game plays them: `node tools/crowd/judge.ts 1,14 [30] [--spoiled]`, places in the street, or with `--seeds` people by their seed. */
import { createHash } from 'node:crypto'
import { globSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { inverse, mul, rotate } from '../../src/body/quat.ts'
import { BONES, PARENTS } from '../../src/body/skeleton.ts'
import type { Frame } from '../../src/crowd/format.ts'
import { FAR_BONES, FAR_PARENTS } from '../../src/crowd/skeleton.ts'
import { createPerson } from '../../src/person/person.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { mixed, moves, soleOf, type Made } from './moves.ts'
import { near, type Near } from './near.ts'
import { STREET } from './street.ts'

if (!process.env.CROWD_ENGINE) throw new Error('Say which engine to hold them against: CROWD_ENGINE=. for the one of this folder.')
const from = (path: string) => import(pathToFileURL(resolve(process.env.CROWD_ENGINE!, path)).href)
const { judge } = await from('src/motion/rules.ts'), { centreOfMass, createRig } = await from('src/motion/solver.ts')
const FPS = 60, index = BONES.map((_, b) => { let i = b; while (!FAR_BONES.includes(BONES[i])) i = PARENTS[i]; return FAR_BONES.indexOf(BONES[i]) })

/** Where a clip is after `t` seconds, with the ground it covered. */
export function playing(c: Made, when: number): Frame {
  const t = Math.max(0, when)
  const n = c.frames, turns = c.loops ? Math.floor(t / (c.seconds || 1) + 1e-9) : 0, u = c.seconds ? (c.loops ? Math.max(0, t / c.seconds - turns) * n : Math.min(n - 1, (t / c.seconds) * (n - 1))) : 0, i = Math.min(n - 1, Math.floor(u)), w = u - i
  const f = mixed(c.list[i], c.list[c.loops ? (i + 1) % n : Math.min(n - 1, i + 1)], w), way = c.gone ? c.gone[i] + (c.gone[Math.min(n - 1, i + 1)] - c.gone[i]) * w : (turns + u / n) * c.metres, up = ((c.rise ?? 0) * (turns * n + u)) / n
  return { turn: f.turn, place: f.place.map(([x, y, z]) => [x, y + up, z + way] as Vec3) }
}
/** Clips one after the other, each loop for so many turns. */
export function row(list: [Made, number][], fps = FPS): Frame[] {
  const out: Frame[] = []
  let t = 0, begin = 0, way = 0, up = 0
  for (const [c, turns] of list) {
    const long = c.seconds * turns
    for (; t < begin + long - 1e-9; t += 1 / fps) { const f = playing(c, t - begin); out.push({ turn: f.turn, place: f.place.map(([x, y, z]) => [x, y + up, z + way] as Vec3) }) }
    begin += long; way += c.metres * turns; up += (c.rise ?? 0) * turns
  }
  return out
}
const posed = (f: Frame) => ({ position: index.map((i) => f.place[i]), rotation: index.map((i) => f.turn[i]) })

/** A finding of one check in a row of clips. */
interface Finding { check: string; value: number; limit: number; at: string; /** why it is let pass */ known?: string }

/** What the movement engine is made of, its tests aside. */
const ENGINE = (() => { const root = `${process.env.CROWD_ENGINE}/src/motion`, sum = createHash('sha256'); for (const f of globSync('**/*.{ts,json}', { cwd: root }).filter((n) => !n.includes('.test.')).sort()) sum.update(f).update(readFileSync(`${root}/${f}`)); return sum.digest('hex').slice(0, 16) })()
/** Flaws of one engine in one person, let pass up to the value seen. With any other engine they count again. */
const KNOWN = [
  { engine: 'cab861694733cb81', seed: 80, in: 'lift', check: 'trembles', value: 1, why: 'engine f433887: the right wrist goes back for a sixtieth of a second on its way to the box' },
]

/** How often a joint turns back for a single frame, faster than 60 degrees a second before, during and after it. */
function trembling(list: Frame[]): Finding {
  const f: Finding = { check: 'trembles', value: 0, limit: 0, at: '' }
  FAR_PARENTS.forEach((p, i) => {
    if (p < 0) return
    const bent = list.map((l) => mul(inverse(l.turn[p]), l.turn[i])), steps = bent.slice(1).map((q, k) => { const [x, y, z, w] = mul(inverse(bent[k]), q), s = (w < 0 ? -2 : 2) * (180 / Math.PI); return [x * s, y * s, z * s] })
    for (let k = 2; k < steps.length; k++) {
      const [a, b, c] = [steps[k - 2], steps[k - 1], steps[k]], along = (u: number[], v: number[]) => u.reduce((s, x, n) => s + x * v[n], 0)
      if (Math.min(...[a, b, c].map((v) => Math.hypot(...v))) > 2 && along(a, b) < 0 && along(b, c) < 0) { f.value++; f.at = `${FAR_BONES[i]} ${(k / 30).toFixed(2)}` }
    }
  })
  return f
}

/** How often a clip on its way holds the same pose for two frames. Its own frames are looked at: the ticks of a game fall between them, and may miss it. */
function repeated(clips: Made[]): Finding {
  const f: Finding = { check: 'same pose twice', value: 0, limit: 0, at: '' }
  for (const c of new Set(clips)) {
    const step = c.seconds / (c.loops ? c.frames : c.frames - 1), list = Array.from({ length: c.loops ? 2 * c.frames : c.frames }, (_, i) => playing(c, i * step)), moved = list.slice(1).map((l, i) => Math.max(...l.place.map((p, k) => Math.hypot(...p.map((v, x) => v - list[i].place[k][x])))))
    moved.forEach((m, i) => { if (m < 1e-5 && Math.max(moved[i - 1] ?? 0, moved[i + 1] ?? 0) > 0.3 * step) { f.value++; f.at = `${c.name} ${(i * step).toFixed(2)}` } })
  }
  return f
}

/** The body in the air falls as anything does. Between two frames it goes in a straight line, so the fall is read from the curve that fits the whole flight best, not from its first and last tick. */
function falling(rig: Parameters<typeof soleOf>[0], list: Frame[]): Finding {
  const f: Finding = { check: 'fall off g', value: 0, limit: 0.3, at: '' }, up = list.map((l) => (['l', 'r'] as const).every((s) => soleOf(rig, l, s).every((p) => p[1] >= 0.004)))
  for (let k = 3; k < list.length; k++) if (up[k] && !up[k - 1]) {
    let end = k
    while (up[end]) end++
    const high = end < list.length ? list.slice(k + 1, end - 1).map((l): number => centreOfMass(rig, posed(l))[1]) : [], n = high.length
    if (n < 4) continue
    // least squares on 1, t and t * t, with t counted from the middle
    const t = high.map((_, i) => (i - (n - 1) / 2) / FPS), sum = (g: (t: number, i: number) => number) => t.reduce((s, x, i) => s + g(x, i), 0), two = sum((x) => x * x), four = sum((x) => x ** 4), bend = (n * sum((x, i) => x * x * high[i]) - two * sum((_, i) => high[i])) / (n * four - two * two), off = Math.abs((-2 * bend) / 9.81 - 1)
    if (off > f.value) { f.value = off; f.at = `body ${(k / FPS).toFixed(2)}` }
  }
  return f
}

/** Hands that hold a box go where it goes, from the frame in which it leaves the floor. */
function holding({ rest }: Near, { box, list }: Made): Finding {
  const f: Finding = { check: 'hand off box mm', value: 0, limit: 30, at: '' }, high = box!.places.map((p) => p[1]), low = Math.min(...high), up = high.flatMap((y, i) => (y > low + 0.003 ? [i] : []))
  for (const name of ['hand_l', 'hand_r']) {
    // the palm, 9 cm beyond the wrist, which turns above it
    const k = FAR_BONES.indexOf(name), [wrist, elbow] = [name, name.replace('hand', 'lowerarm')].map((b) => rest[BONES.indexOf(b)]), arm = wrist.map((v, x) => v - elbow[x]), palm = arm.map((v) => (v * 0.09) / Math.hypot(...arm)) as Vec3
    const beside = (i: number) => { const way = rotate(list[i].turn[k], palm); return list[i].place[k].map((v, x) => v + way[x] - box!.places[i][x]) }, one = beside(high[0] > low + 0.003 ? up.at(-1)! : up[0])
    for (const i of up) { const off = Math.hypot(...beside(i).map((v, x) => v - one[x])) * 1000; if (off > f.value) { f.value = off; f.at = `${name} ${(i / 30).toFixed(2)}` } }
  }
  return f
}

/** What follows what in a game. */
const FOLLOWS = [
  ...['stand', 'stand-other', 'walk-slow', 'walk', 'walk-fast', 'run', 'crouch', 'stairs-up', 'stairs-down'].map((n) => [n, n]),
  ['stand', 'to-other'], ['to-other', 'stand-other'], ['stand-other', 'from-other'], ['from-other', 'stand'], ['stand', 'start-left'], ['stand', 'start-right'], ['start-left', 'walk'], ['start-right', 'walk'],
  ['walk', 'stop'], ['stop', 'stand'], ['run', 'stop-run'], ['stop-run', 'stand'], ['stand', 'crouch-down'], ['crouch-down', 'crouch'], ['crouch', 'crouch-up'], ['crouch-up', 'stand'], ['stand', 'lift'], ['put-down', 'stand'],
]
const STEP = 1 / 30
/** By how much each joint misses, in the middle one of seven frames, what the three to each side foretell: place in millimeters, speed in meters a second, turn in degrees. */
function missed(f: Frame[]): number[][][] {
  const guess = (v: number[]) => (v[0] - 6 * v[1] + 15 * v[2] + 15 * v[4] - 6 * v[5] + v[6]) / 20
  return f[3].place.map((_, i) => {
    const line = [0, 1, 2].map((k) => f.map((g) => g.place[i][k])), q = f.map((g) => g.turn[i]).map((r) => (r.reduce((s, v, k) => s + v * f[3].turn[i][k], 0) < 0 ? r.map((v) => -v) : r))
    return [
      line.map((v) => (guess(v) - v[3]) * 1000),
      line.map((v) => (6 * v[3] - 4 * v[2] + v[1] - 4 * v[4] + v[5]) / (2 * STEP)),
      [0, 1, 2, 3].map((k) => ((guess(q.map((r) => r[k])) - q[3][k]) * 360) / Math.PI),
    ]
  })
}
const LEGS = new Set(['calf', 'foot', 'ball'].flatMap((n) => [`${n}_l`, `${n}_r`]).map((n) => FAR_BONES.indexOf(n)))

/**
 * How well one clip goes on into the next. The moment where they meet is foretold from three frames to each side. A foot that comes
 * down is never quite where it is foretold, so what counts is how much further off the meeting is than any other moment of the two clips.
 * A gait begins as the left foot hits the floor and the right one leaves it. Where the film it was cut from is known, both legs are
 * held against that: it has no seam there, and its planted feet are held as those of the clip are. The stop of a run begins at such a landing too.
 */
export function seams(made: Made[]): Finding[] {
  const out: Finding[] = [], of = (name: string) => made.find((m) => m.name === name)!
  for (const [one, two] of FOLLOWS) {
    const a = of(one), b = of(two), long = a.seconds * (a.loops ? 2 : 1)
    const at = (t: number): Frame => { if (t < 0) return playing(a, long + t); const f = playing(b, t); return { turn: f.turn, place: f.place.map(([x, y, z]) => [x, y + (a.rise ?? 0) * (a.loops ? 2 : 1), z + a.metres * (a.loops ? 2 : 1)] as Vec3) } }
    const around = (t: number) => [-3, -2, -1, 0, 1, 2, 3].map((k) => at(t + k * STEP)), off = (t: number) => missed(around(t)).map((o) => o.map((v) => Math.hypot(...v)))
    const usual = FAR_BONES.map(() => [0, 0, 0])
    // a loop meets itself once every turn: that is no other moment, and would excuse what is looked for
    const meets = (t: number) => { const c = t < 0 ? a : b, on = Math.abs(t) % c.seconds; return c.loops && Math.min(on, c.seconds - on) < 3.5 * STEP }
    for (let k = 4; k < 26; k++) for (const t of [-k * STEP, k * STEP]) if (!meets(t) && Math.abs(t) + 4 * STEP < (t < 0 ? long : b.seconds * (b.loops ? 2 : 1))) off(t).forEach((o, i) => o.forEach((v, x) => { usual[i][x] = Math.max(usual[i][x], v) }))
    // left and right take turns; the root is only where the ground is counted from
    const twin = FAR_BONES.map((n) => FAR_BONES.indexOf(n.endsWith('_l') ? n.replace(/_l$/, '_r') : n.replace(/_r$/, '_l'))), here = off(0)
    // every gait begins as the left foot hits the floor, which stops it from one frame to the next and jerks its knee, at every landing of the film: their speed says nothing about the seam
    const landing = new Set(b.metres ? ['calf_l', 'foot_l', 'ball_l'].map((n) => FAR_BONES.indexOf(n)) : [])
    const own = a.film && (one === two || two === 'stop-run') ? missed(a.film) : undefined
    for (const [x, [check, limit]] of ([['seam place mm', 5], ['seam speed m/s', 0.1], ['seam turn deg', 1]] as [string, number][]).entries()) {
      const more = here.map((o, i) => (i === 0 || (own ? LEGS.has(i) : x === 1 && landing.has(i)) ? 0 : Math.max(0, o[x] - Math.max(usual[i][x], usual[twin[i]][x])))), value = Math.max(...more)
      out.push({ check, value, limit, at: `${FAR_BONES[more.indexOf(value)]} ${one} > ${two}` })
    }
    if (own) {
      const clip = missed(around(0))
      for (const [x, [check, limit]] of ([['leg place mm', 1], ['leg speed m/s', 0.1], ['leg turn deg', 0.3]] as [string, number][]).entries()) {
        const [value, i] = [...LEGS].map((i) => [Math.hypot(...clip[i][x].map((v, k) => v - own[i][x][k])), i]).reduce((p, q) => (q[0] > p[0] ? q : p))
        out.push({ check, value, limit, at: `${FAR_BONES[i]} ${one} > ${two}` })
      }
    }
  }
  return out
}

export function judged(who: Near, made: Made[]) {
  const rig = createRig(who.whole.measures), of = (name: string) => made.find((m) => m.name === name)!, out: { name: string; findings: Finding[] }[] = []
  const see = (name: string, list: [string, number][], like?: string, ground?: (x: number, z: number) => number) => {
    const clips = list.map(([n, k]): [Made, number] => [of(n), k]), findings: Finding[] = judge(rig, row(clips).map(posed), { fps: FPS, like, ground })
    // between two frames of a clip nothing can tremble: that one is looked for frame by frame
    out.push({ name, findings: findings.map((f) => (f.check === 'trembles' ? trembling(row(clips, 30)) : f.check === 'same pose twice' && !f.value ? repeated(clips.map(([c]) => c)) : f.check === 'fall off g' ? falling(rig, row(clips)) : f)) })
  }
  see('stand', [['stand', 2]])
  see('stand-other', [['stand', 1], ['to-other', 1], ['stand-other', 2], ['from-other', 1], ['stand', 1]])
  for (const n of ['walk-slow', 'walk', 'walk-fast']) see(n, [[n, 4]], 'walk')
  see('run', [['run', 5]], 'run')
  for (const n of ['start-left', 'start-right']) see(n, [['stand', 1], [n, 1], ['walk', 2]], 'walk')
  see('stop', [['walk', 2], ['stop', 1], ['stand', 1]], 'walk')
  see('stop-run', [['run', 3], ['stop-run', 1], ['stand', 1]], 'run')
  for (const n of ['stairs-up', 'stairs-down']) { const c = of(n); see(n, [[n, 4]], undefined, (_, z) => (c.rise! / 2) * Math.floor((z - c.edge!) / (c.metres / 2) + 1e-6)) }
  see('crouch', [['stand', 1], ['crouch-down', 1], ['crouch', 1], ['crouch-up', 1], ['stand', 1]])
  see('lift', [['stand', 1], ['lift', 1]])
  see('put-down', [['put-down', 1], ['stand', 1]])
  for (const n of ['lift', 'put-down']) out.find((o) => o.name === n)!.findings.push(holding(who, of(n)))
  for (const f of seams(made)) { const last = out.find((o) => o.name === 'seams') ?? out[out.push({ name: 'seams', findings: [] }) - 1], had = last.findings.find((x) => x.check === f.check); if (!had) last.findings.push(f); else if (f.value > had.value) Object.assign(had, f) }
  for (const { name, findings } of out) for (const f of findings) if (f.value > f.limit) f.known = KNOWN.find((k) => k.engine === ENGINE && k.seed === who.person.seed && k.in === name && k.check === f.check && f.value <= k.value)?.why
  return out
}

/** Clips spoiled on purpose: every check has to say so. */
export const SPOILED: { check: string; in: string; how: (c: Made) => void }[] = (() => {
  const k = (n: string) => FAR_BONES.indexOf(n), turnBy = (f: Frame, i: number, deg: number) => { const a = (deg * Math.PI) / 360, [x, y, z, w] = f.turn[i], s = Math.sin(a), c = Math.cos(a); f.turn[i] = [x * c + w * s, y * c + z * s, z * c - y * s, w * c - x * s] }
  return [
    { check: 'slide mm', in: 'walk', how: (c) => c.list.forEach((f, i) => { for (const n of ['foot_l', 'ball_l']) f.place[k(n)][2] += 0.0008 * i }) },
    { check: 'sinks mm', in: 'walk', how: (c) => c.list.forEach((f) => { for (const n of ['foot_l', 'ball_l']) f.place[k(n)][1] -= 0.006 }) },
    { check: 'jolt g', in: 'walk', how: (c) => c.list[9].place.forEach((p) => { p[1] += 0.2 }) },
    { check: 'trembles', in: 'walk', how: (c) => c.list.forEach((f, i) => { turnBy(f, k('lowerarm_l'), i % 2 ? 4 : -4) }) },
    { check: 'knee forwards deg', in: 'stand', how: (c) => c.list.forEach((f) => { f.place[k('calf_l')][2] -= 0.08 }) },
    { check: 'same pose twice', in: 'stop', how: (c) => { for (const i of [7, 8]) { c.list[i] = structuredClone(c.list[6]); c.gone![i] = c.gone![6] } } },
    { check: 'speed x', in: 'walk', how: (c) => { c.list[9].place[k('lowerarm_l')][2] += 0.08 } },
    { check: 'fall off g', in: 'run', how: (c) => { const high = c.list.map((f) => f.place[k('pelvis')][1]), low = Math.min(...high); c.list.forEach((f, i) => f.place.forEach((p) => { p[1] += 0.8 * (high[i] - low) })) } },
    { check: 'hand off box mm', in: 'lift', how: (c) => c.list.slice(-8).forEach((f, i) => { f.place[k('hand_r')][1] -= 0.02 * i }) },
    { check: 'seam place mm', in: 'walk', how: (c) => { c.list.splice(-2); c.frames -= 2 } },
    { check: 'seam speed m/s', in: 'run', how: (c) => c.list.slice(-3).forEach((f, i) => { f.place[k('hand_l')][2] += 0.01 * (i + 1) }) },
    ...['run', 'walk-fast'].flatMap((name) => [
      { check: 'leg place mm', in: name, how: (c: Made) => { for (const n of ['foot_l', 'ball_l']) c.list[0].place[k(n)][2] += 0.002 } },
      { check: 'leg turn deg', in: name, how: (c: Made) => turnBy(c.list[0], k('calf_l'), 0.6) },
      { check: 'leg place mm', in: name, how: (c: Made) => { const left = (c.frames - 1) / c.frames; c.list.pop(); c.frames--; c.seconds *= left; c.metres *= left } },
    ]),
    { check: 'leg place mm', in: 'stop-run', how: (c) => { for (const n of ['foot_l', 'ball_l']) c.list[0].place[k(n)][2] += 0.002 } },
    { check: 'seam turn deg', in: 'stop', how: (c) => c.list.slice(0, 3).forEach((f) => turnBy(f, k('head'), 4)) },
  ]
})()
if (import.meta.main) {
  const [list = '1', rate = '30'] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
  for (const i of list.split(',')) {
    const who = near(process.argv.includes('--seeds') ? createPerson(+i) : STREET[+i]), t0 = performance.now(), made = moves(who, +rate), frames = made.reduce((s, m) => s + m.frames, 0)
    console.log(`person ${i}: ${made.length} clips, ${frames} frames, ${frames * 14 * FAR_BONES.length} bytes, ${(performance.now() - t0).toFixed(0)} ms`)
    console.log(made.map((m) => `${m.name} ${m.frames}f ${m.seconds}s ${m.metres}m${m.rise ? ` ${m.rise}m up` : ''}`).join('; '))
    if (process.argv.includes('--spoiled')) for (const { check, in: name, how } of SPOILED) {
      const list = structuredClone(made)
      how(list.find((m) => m.name === name)!)
      const found = judged(who, list).flatMap((o) => o.findings).filter((f) => f.check === check && f.value > f.limit)
      console.log(`  spoiled ${name}: ${check} ${found.length ? `found, ${Math.max(...found.map((f) => f.value)).toFixed(1)}` : '** NOT FOUND'}`)
    } else for (const { name, findings } of judged(who, made)) console.log(' ', name.padEnd(12), findings.map((f) => `${f.value > f.limit && !f.known ? '** ' : ''}${f.check} ${f.value.toFixed(1)}${f.value > f.limit ? ` (${f.limit}) at ${f.at}${f.known ? `, known: ${f.known}` : ''}` : ''}`).join(', '))
  }
}
