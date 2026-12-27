/** Rule 7 on what is done standing: crouch, lift a box, pick something up. The skin itself is held against the box.
 *  node checks-acts.ts <body> [crouch|lift|shoulder|pick]     node checks-acts.ts broken: each check first catches a version broken on purpose */
import { localRotations } from '../../src/body/joints.ts'
import { forward } from '../../src/body/pose.ts'
import { rotate } from '../../src/body/quat.ts'
import { bone } from '../../src/body/skeleton.ts'
import type { Frame } from '../../src/motion/mover.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { HOIST, type Thing } from './acts.ts'
import { CURVES, PIECES, someone } from './body.ts'
import { handFrame } from './hand.ts'
import { drawOf } from './learned.ts'
import { People } from './pieces.ts'
import { check, f, FASTEST, line, SIDES, sub, tick, WHO, type Body, type Tick } from './rules.ts'

type Side = 'l' | 'r'
type Kind = 'crouch' | 'lift' | 'shoulder' | 'pick'
const BOXES: [Vec3, number][] = [[[0.32, 0.24, 0.24], 4], [[0.46, 0.34, 0.34], 15]]
/** one moment: the thing, the skin, and whether it is held by now */
interface Moment { thing?: Thing; skin: Float32Array; held: boolean; /** seconds since the box set off for the shoulder */ on: number; com: Vec3; palm: Record<Side, Vec3> }
interface Film { ticks: Tick[]; moments: Moment[]; hand: Record<Side, number[]> }

function film(s: Body, kind: Kind, piece: number, thing?: Thing): Film {
  const m = new People(s.rig, s.person, CURVES, PIECES, drawOf(1)), ticks: Tick[] = [], moments: Moment[] = []
  m.only = { piece }
  m.advance(1 / 60)
  const act = m.prepare(kind === 'shoulder' ? 'lift' : kind, thing, kind === 'shoulder'), hand: Film['hand'] = { l: [], r: [] }
  // the skin beyond the wrist, found with the arms held out where nothing else is near
  const out = { arm: { abd: 1, elbow: 0.1 } }, rotations = localRotations(s.rig.measures, { l: out, r: out }), wide = forward(s.rig.rest, { rotations, translation: [0, 0, 0] }), skin = s.skin({ rotations, translation: [0, 0, 0] })
  for (const q of SIDES) {
    const w = wide.position[bone(`hand_${q}`)], way = sub(w, wide.position[bone(`lowerarm_${q}`)]), n = Math.hypot(...way)
    for (let i = 0; i < skin.length / 3; i++) { const d = sub([skin[3 * i], skin[3 * i + 1], skin[3 * i + 2]], w); if (Math.hypot(...d) < 0.26 && (d[0] * way[0] + d[1] * way[1] + d[2] * way[2]) / n > 0) hand[q].push(i) }
  }
  const palm = (g: Frame, q: Side): Vec3 => { const h = handFrame(s.rig, q), k = bone(`hand_${q}`), on = rotate(g.world.rotation[k], [0, 1, 2].map((c) => (h.d[c] * 0.62 - h.u[c] * 0.36) * h.palm) as Vec3); return g.world.position[k].map((v, c) => v + on[c]) as Vec3 }
  m.act()
  for (let i = 0; i < 60 * 8.5; i++) {
    const g: Frame = m.advance(1 / 60)
    ticks.push(tick(s, g, (x, z) => m.ground(x, z)))
    moments.push({ thing: thing && { ...thing, at: [...thing.at] }, skin: s.skin(g.pose).slice(), held: !!thing && act.t > act.piece.low + (kind === 'pick' ? 0.02 : -0.02), on: act.on, com: g.com, palm: { l: palm(g, 'l'), r: palm(g, 'r') } })
    if (act.done && (kind !== 'shoulder' || act.on > 2.3)) break
  }
  return { ticks, moments, hand }
}
/** a point in the frame of the box, from its middle */
const into = (b: Thing, x: number, y: number, z: number): Vec3 => { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), d = [x - b.at[0], y - b.at[1], z - b.at[2]], u = d[0] * c - d[2] * s, r = Math.cos(b.roll), t = Math.sin(b.roll); return [u * r + d[1] * t, d[1] * r - u * t, d[0] * s + d[2] * c] }

/** How the thing and the skin get on with each other, in millimetres. */
function holds({ ticks, moments, hand }: Film) {
  const out = { hand: 0, handAt: '', body: 0, bodyAt: '', gap: 0, gapAt: '', slip: 0, slipAt: '', sunk: 0, rest: 0, snap: 0, snapAt: '', lean: 0, leanAt: '' }, first: Partial<Record<Side, Vec3>> = {}
  const own = new Set([...hand.l, ...hand.r])
  moments.forEach((m, i) => {
    const b = m.thing, when = (i / 60).toFixed(2)
    // both weights against the ground under the feet, along the way the person faces
    if (ticks[i].contact.l && ticks[i].contact.r) {
      const share = b && m.held ? b.mass / (b.mass + 80) : 0, z = m.com[2] * (1 - share) + (b?.at[2] ?? 0) * share, all = SIDES.flatMap((s) => Object.values(ticks[i].soles[s]).map((p) => p[2])), off = Math.max(Math.min(...all) - z, z - Math.max(...all))
      if (off > out.lean) (out.lean = off), (out.leanAt = when)
    }
    if (!b) return
    const half = b.size.map((v) => v / 2)
    for (let k = 0; k < m.skin.length / 3; k++) {
      const p = into(b, m.skin[3 * k], m.skin[3 * k + 1], m.skin[3 * k + 2]), deep = b.round ? half[0] - Math.hypot(...p) : Math.min(...p.map((v, c) => half[c] - Math.abs(v)))
      if (deep <= 0) continue
      if (own.has(k)) { if (deep > out.hand) (out.hand = deep), (out.handAt = when) }
      else if (deep > out.body) (out.body = deep), (out.bodyAt = `${when} y ${m.skin[3 * k + 1].toFixed(2)}`)
    }
    out.sunk = Math.max(out.sunk, half[1] - b.at[1])
    if (i > 2) {
      const [a, c, d, e] = [0, 1, 2, 3].map((n) => moments[i - n].thing!.at), g = Math.hypot(...[0, 1, 2].map((n) => a[n] - 3 * c[n] + 3 * d[n] - e[n])) * 3600 / 9.81
      if (g > out.snap) (out.snap = g), (out.snapAt = when)
    }
    if (!m.held) return
    for (const s of b.round ? (['r'] as const) : SIDES) {
      const g = s === 'l' ? 1 : -1
      let near = Infinity
      for (const k of hand[s]) {
        const p = into(b, m.skin[3 * k], m.skin[3 * k + 1], m.skin[3 * k + 2])
        near = Math.min(near, b.round ? Math.hypot(...p) - half[0] : Math.hypot(Math.max(0, g * p[0] - half[0]), Math.max(0, Math.abs(p[1]) - half[1]), Math.max(0, Math.abs(p[2]) - half[2])))
      }
      // the left hand goes round the edge, bears the box from below and leaves
      if (s === 'l' && m.on > HOIST.leave[0]) continue
      if (near > out.gap) (out.gap = near), (out.gapAt = `${s} ${when}`)
      if (s === 'l' && m.on > 0) continue
      const w = into(b, ...m.palm[s])
      first[s] ??= w
      const by = b.round ? Math.abs(Math.hypot(...w) - Math.hypot(...first[s]!)) : Math.hypot(...sub(w, first[s]!))
      if (by > out.slip) (out.slip = by), (out.slipAt = `${s} ${when}`)
    }
  })
  // at the end it lies on somebody: between its lower face and the skin under it there is no air
  const end = moments.at(-1)!
  if (end.on > 1.9) {
    let top = -Infinity
    for (let k = 0; k < end.skin.length / 3; k++) { const p = into(end.thing!, end.skin[3 * k], end.skin[3 * k + 1], end.skin[3 * k + 2]); if (!own.has(k) && Math.abs(p[0]) < end.thing!.size[0] / 2 && Math.abs(p[2]) < end.thing!.size[2] / 2 && p[1] < 0) top = Math.max(top, p[1]) }
    out.rest = -end.thing!.size[1] / 2 - top
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, typeof v === 'number' && k !== 'snap' ? v * 1000 : v])) as typeof out
}
const say = (h: ReturnType<typeof holds>) => `hand inside ${f(h.hand)} mm (${h.handAt}) | body inside ${f(h.body)} (${h.bodyAt}) | lets go ${f(h.gap)} (${h.gapAt}) | palm slips ${f(h.slip)} (${h.slipAt}) | under the floor ${f(h.sunk)} | air under it ${f(h.rest)} | box ${f(h.snap)} g | off balance ${f(h.lean)} (${h.leanAt})`
const box = ([size, mass]: [Vec3, number]): Thing => ({ size, mass, at: [0, 0, 0], yaw: 0, roll: 0 })
const ball = (): Thing => ({ size: [0.07, 0.07, 0.07], mass: 0.1, at: [0, 0, 0], yaw: 0, roll: 0, round: true })

const [who = 'man', only] = process.argv.slice(2)
if (who === 'broken') {
  const good = film(someone(WHO.man), 'lift', 0, box(BOXES[0])), whole = holds(good), ruled = check(good.ticks, 0, 9)
  console.log('whole  ', say(whole), '\n       ', line(ruled))
  const copy = (): Film => ({ ...good, ticks: good.ticks.map((t) => ({ ...t, p: t.p.map((v) => [...v] as Vec3), soles: structuredClone(t.soles) })), moments: good.moments.map((m) => ({ ...m, skin: m.skin.slice(), palm: { ...m.palm }, thing: { ...m.thing!, at: [...m.thing!.at] as Vec3 } })) })
  const tell = (name: string, x: Film, caught: (h: ReturnType<typeof holds>, c: ReturnType<typeof check>) => boolean) => { const h = holds(x), c = check(x.ticks, 0, 9); console.log(caught(h, c) && !caught(whole, ruled) ? 'caught ' : 'MISSED ', name.padEnd(30), say(h)) }
  const late = good.moments.findIndex((m) => m.held) + 20
  const push = (x: Film, i: number, s: Side, by: number) => { for (const k of x.hand[s]) x.moments[i].skin[3 * k] += by }
  let x = copy(); for (let i = late; i < late + 5; i++) push(x, i, 'l', 0.03)
  tell('a hand lets go', x, (h) => h.gap > 8)
  x = copy(); for (let i = late; i < late + 5; i++) push(x, i, 'l', -0.03)
  tell('a hand through the wall', x, (h) => h.hand > 12)
  x = copy(); for (let i = late; i < x.moments.length; i++) x.moments[i].thing!.at[2] -= 0.08
  tell('box through the body', x, (h) => h.body > 10)
  x = copy(); for (const m of x.moments) m.thing!.at[1] -= 0.01
  tell('box under the floor', x, (h) => h.sunk > 2)
  x = copy(); x.moments[late].thing!.at[1] += 0.03
  tell('box jumps one frame', x, (h) => h.snap > 20)
  x = copy(); for (let i = late; i < x.moments.length; i++) x.moments[i].palm.r = [x.moments[i].palm.r[0], x.moments[i].palm.r[1] + 0.03, x.moments[i].palm.r[2]]
  tell('hand slides along the box', x, (h) => h.slip > 25)
  x = copy(); for (const m of x.moments) m.com = [m.com[0], m.com[1], m.com[2] + 0.2]
  tell('weight ahead of the toes', x, (h) => h.lean > 10)
  x = copy(); x.ticks.forEach((t, i) => { if (i > late) for (const k of ['heel', 'ball', 'toe'] as const) t.soles.l[k][0] += 0.0004 * (i - late) })
  tell('foot creeps', x, (_, c) => c.slide > 10)
} else {
  const s = someone(WHO[who]), all = PIECES.pieces as { kind: string }[]
  for (const kind of ['crouch', 'lift', 'shoulder', 'pick'] as const) {
    if (only && only !== kind) continue
    const boxed = kind === 'lift' || kind === 'shoulder'
    for (let k = 0; k < all.filter((p) => p.kind === (kind === 'shoulder' ? 'lift' : kind)).length; k++)
      for (const b of boxed ? BOXES.map(box) : [kind === 'pick' ? ball() : undefined]) {
        const x = film(s, kind, k, b), name = `${who} ${kind} ${k}${boxed ? ` ${b!.mass} kg` : ''}`
        console.log(name.padEnd(20), line(check(x.ticks, 0, 9, FASTEST)))
        console.log(''.padEnd(20), say(holds(x)))
      }
  }
}
