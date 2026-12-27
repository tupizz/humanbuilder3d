/**
 * node tools/life-hands.ts [sheet]                    every hold large, on three bodies, with the gap from each fingertip to the skin it holds: out/life/hands.png
 * node tools/life-hands.ts wait <group> [seconds]     the same three people in movement, ten times a second: how deep one arm goes into the other, how near two people come, how fast a hand is
 */
import { mkdirSync } from 'node:fs'
import type { Angles } from '../src/body/joints.ts'
import { bone } from '../src/body/skeleton.ts'
import { cast } from '../src/life/cast.ts'
import { QUARTER } from '../src/life/shape.ts'
import { Waiting } from '../src/life/waiting.ts'
import { PEOPLE } from '../src/motion/scenarios.ts'
import { createPerson } from '../src/person/person.ts'
import { fitted } from './life-clay.ts'
import { writePng } from './preview/png.ts'
import { render, type Picture } from './preview/raster.ts'
import { label, sheet } from './preview/sheet.ts'
import { clay, DATA, figure, type Figure } from './preview/subjects/learned.ts'
import { gaps, part } from './skin-gap.ts'

const { indices } = DATA.worn, FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'], HAND = '(hand|thumb|index|middle|ring|pinky)'
const arm = (f: Figure, s: string) => part(f.joined, indices, new RegExp(`^(upperarm|lowerarm|${HAND}).*_${s}$`))
const fore = (f: Figure, s: string) => part(f.joined, indices, new RegExp(`^(lowerarm|${HAND}).*_${s}$`))
const least = (v: number[]) => v.reduce((a, b) => Math.min(a, b), 60)

/** The skin within 25 mm of the lowest point of the left elbow. */
function underside(f: Figure, p: Float32Array): number[] {
  const { vertices } = part(f.joined, indices, /^(upperarm|lowerarm).*_l$/), low = vertices.reduce((a, b) => (p[b * 3 + 1] < p[a * 3 + 1] ? b : a))
  return vertices.filter((v) => Math.hypot(p[v * 3] - p[low * 3], p[v * 3 + 1] - p[low * 3 + 1], p[v * 3 + 2] - p[low * 3 + 2]) < 0.025)
}

function holds() {
  const people = [['medio', cast(0)[1].person], ['pesado', createPerson(1, PEOPLE.heavy)], ['mulher', cast(0)[2].person]] as const
  const rows: Picture[][] = []
  for (const [name, person] of people) {
    const f = figure(person), { folded, propped, front, behind, hip, face } = fitted(f).holds
    const trunk = part(f.joined, indices, /^(pelvis|spine|thigh|hip|clavicle)/), head = part(f.joined, indices, /^(head|jaw|neck)/)
    const joints = (q: number[]) => ({ flex: q[0], abd: q[1], rot: q[2], elbow: q[3], pronation: q[4], wrist: q[5], deviation: q[6], fist: q[7] / QUARTER })
    const views = [
      ['bracos cruzados', folded.l, 'l', arm(f, 'r'), -30, 6], ['mao de baixo', folded.l, 'r', arm(f, 'l'), 40, 6], ['na frente', front.l, 'l', arm(f, 'r'), 0, 6], ['atras', behind.l, 'r', arm(f, 'l'), 180, 6],
      ['apoiado', propped.l, 'r', arm(f, 'l'), 25, -4], ['queixo', [face[0], hip[1]], 'l', head, 20, 6], ['quadril', hip, 'l', trunk, 45, 6],
    ] as const
    rows.push(views.map(([what, [l, r], side, on, azimuth, elevation]) => {
      const { positions, world } = f.hold({ l: { arm: joints(l) }, r: { arm: joints(r) } } as Angles)
      const tips = FINGERS.map((d) => least(gaps(positions, indices, part(f.joined, indices, new RegExp(`^${d}_03_${side}$`)), on)))
      const deep = least(gaps(positions, indices, fore(f, side), on, 0.03))
      console.log(name.padEnd(7), what.padEnd(16), 'mm to the skin:', FINGERS.map((d, i) => `${d} ${tips[i].toFixed(0)}`).join(', '), '| nearest or deepest', deep.toFixed(0))
      const [x, y, z] = world.position[bone(`middle_01_${side}`)]
      const p = render(clay(positions), { azimuth, elevation, target: [x, y + 0.02, z], span: 0.3 }, { width: 420, height: 420, supersample: 2 })
      if (what === 'apoiado') console.log(name.padEnd(7), 'the point of the elbow', least(gaps(positions, indices, { vertices: underside(f, positions), triangles: [] }, part(f.joined, indices, /^(hand|thumb_01|(index|middle|ring|pinky)_01).*_r$/))).toFixed(1), 'mm from the palm')
      label(p, `${name} ${what}`, 8, 8, 2)
      label(p, `mm ${tips.map((t) => t.toFixed(0)).join(' ')}`, 8, 400, 2)
      return p
    }))
  }
  // a column for each body
  const s = sheet(rows[0].map((_, i) => rows.map((r) => r[i])))
  mkdirSync('out/life', { recursive: true })
  writePng('out/life/hands.png', s.width, s.height, s.rgb)
}

/** round pieces of a body that could meet somebody else's, metres */
const ROUND: [string, number][] = [...['l', 'r'].flatMap((s): [string, number][] => [[`upperarm_${s}`, 0.06], [`lowerarm_${s}`, 0.045], [`hand_${s}`, 0.035], [`middle_01_${s}`, 0.03], [`middle_03_${s}`, 0.015], [`thigh_${s}`, 0.1]]), ['spine_03', 0.15], ['spine_01', 0.14], ['pelvis', 0.15]]

function moving(group: number, seconds: number) {
  const members = cast(group), bodies = members.map((m) => figure(m.person)), waiting = new Waiting(members, true, undefined, bodies.map(fitted))
  const skins = bodies.map((f) => ({ l: [fore(f, 'l'), arm(f, 'r')], r: [fore(f, 'r'), arm(f, 'l')] }))
  const deep = members.map(() => [] as number[]), fast = members.map(() => 0)
  let near = Infinity
  for (let i = 0; i < 360; i++) waiting.step()
  for (let i = 0; i < seconds * 60; i++) {
    if (i === 180) waiting.roll(-1.2, -1.5)
    waiting.step()
    const placed = waiting.people.map(({ frame, spot }) => ROUND.map(([name, radius]) => {
      const [x, y, z] = frame.world.position[bone(name)], sin = Math.sin(spot.turn), cos = Math.cos(spot.turn)
      return { at: [spot.x + x * cos + z * sin, y, spot.z - x * sin + z * cos], radius }
    }))
    for (let a = 0; a < placed.length; a++) for (let b = a + 1; b < placed.length; b++) for (const p of placed[a]) for (const q of placed[b]) near = Math.min(near, Math.hypot(...p.at.map((v, k) => v - q.at[k])) - p.radius - q.radius)
    waiting.people.forEach(({ frame, before }, k) => {
      for (const s of ['l', 'r']) {
        const from = (f: typeof frame) => { const h = f.world.position[bone(`hand_${s}`)], c = f.world.position[bone('spine_03')]; return h.map((v, a) => v - c[a]) }
        const now = from(frame), was = from(before)
        fast[k] = Math.max(fast[k], Math.hypot(...now.map((v, a) => v - was[a])) * 60)
      }
      if (i % 6) return
      const l = frame.world.position[bone('hand_l')], r = frame.world.position[bone('hand_r')]
      if (Math.hypot(...l.map((v, a) => v - r[a])) > 0.45) return void deep[k].push(0)
      const { positions } = bodies[k].pose(frame.pose)
      deep[k].push(Math.min(0, ...(['l', 'r'] as const).map((s) => least(gaps(positions, indices, skins[k][s][0], skins[k][s][1], 0.03)))))
    })
  }
  members.forEach((m, k) => console.log(`group ${group} ${m.id}: one arm in the other, deepest ${(-least(deep[k])).toFixed(1)} mm, over 3 mm in ${deep[k].filter((d) => d < -3).length} of ${deep[k].length} moments; fastest hand ${fast[k].toFixed(2)} m/s`))
  console.log(`group ${group}: two people never nearer than ${(near * 100).toFixed(0)} cm`)
}

const [kind = 'sheet', group = '0', seconds = '20'] = process.argv.slice(2)
if (kind === 'sheet') holds()
else moving(Number(group), Number(seconds))
