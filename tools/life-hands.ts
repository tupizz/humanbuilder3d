/**
 * node tools/life-hands.ts [sheet]                    every hold large as three people live in it, dressed, with the gap from the hand to what it lies on: out/life/hands.png
 * node tools/life-hands.ts wait <group> [seconds]     the same three people in movement, ten times a second: how deep one arm goes into the other, how near two people come, how fast a hand is
 */
import { mkdirSync } from 'node:fs'
import { bone } from '../src/body/skeleton.ts'
import { cast } from '../src/life/cast.ts'
import { here } from '../src/motion/analyse.ts'
import { ROUND } from '../src/life/touch.ts'
import { Waiting } from '../src/life/waiting.ts'
import { PEOPLE } from '../src/motion/scenarios.ts'
import { createPerson } from '../src/person/person.ts'
import { clothGap } from './cloth-gap.ts'
import { clothed, fitted } from './life-clay.ts'
import { writePng } from './preview/png.ts'
import { render, type Picture } from './preview/raster.ts'
import { label, sheet } from './preview/sheet.ts'
import { DATA, figure, type Figure } from './preview/subjects/learned.ts'
import { held } from './life-slip.ts'
import { gaps, part } from './skin-gap.ts'
import { outfitOf, wear } from './worn.ts'

const { indices } = DATA.worn, HAND = '(hand|thumb|index|middle|ring|pinky)'
const arm = (f: Figure, s: string) => part(f.joined, indices, new RegExp(`^(upperarm|lowerarm|${HAND}).*_${s}$`))
const fore = (f: Figure, s: string) => part(f.joined, indices, new RegExp(`^(lowerarm|${HAND}).*_${s}$`))
const least = (v: number[]) => v.reduce((a, b) => Math.min(a, b), 60)

/** What is seen of each hold: its name, the hold, the hand in the middle, from where. */
const VIEWS = [['bracos cruzados', 'cross', 'l', -30, 6], ['mao de baixo', 'cross', 'r', 40, 6], ['atras', 'behind', 'r', 180, 6], ['apoiado', 'face', 'r', 25, -4], ['queixo', 'face', 'l', 20, 6], ['quadril', 'hip', 'l', 45, 6]] as const
/** seconds after which every hand has long come to rest */
const RESTS = 8

function holds() {
  const people = [['medio', cast(0)[1].person], ['pesado', createPerson(1, PEOPLE.heavy)], ['mulher', cast(0)[2].person]] as const, members = cast(0).map((m, i) => ({ ...m, person: people[i][1] }))
  const bodies = members.map(({ person }) => { const f = figure(person), outfit = outfitOf(f); return { f, outfit, fit: fitted(f, outfit), put: wear(f, outfit), gap: clothGap(f, outfit) } }), rows: Picture[][] = people.map(() => [])
  for (const [what, way, side, azimuth, elevation] of VIEWS) held(way, () => {
    const waiting = new Waiting(members, true, undefined, bodies.map((b) => b.fit), here)
    for (let i = 0; i < RESTS * 60; i++) waiting.step()
    waiting.people.forEach(({ frame }, k) => {
      const { outfit, put, gap } = bodies[k], worn = put(frame.pose), near = gap(worn)[side === 'l' ? 0 : 1]
      const [x, y, z] = worn.world.position[bone(`middle_01_${side}`)], p = render(clothed(worn, outfit), { azimuth, elevation, target: [x, y + 0.02, z], span: 0.3 }, { width: 420, height: 420, supersample: 2 })
      console.log(people[k][0].padEnd(7), what.padEnd(16), `${near.hand.toFixed(1)} mm to the ${near.on}`)
      label(p, `${people[k][0]} ${what}`, 8, 8, 2)
      label(p, `mm ${near.hand.toFixed(1)}`, 8, 400, 2)
      rows[k].push(p)
    })
  }, 'l')
  // a column for each body
  const s = sheet(rows[0].map((_, i) => rows.map((r) => r[i])))
  mkdirSync('out/life', { recursive: true })
  writePng('out/life/hands.png', s.width, s.height, s.rgb)
}

function moving(group: number, seconds: number) {
  const members = cast(group), bodies = members.map((m) => figure(m.person)), waiting = new Waiting(members, true, undefined, bodies.map((b) => fitted(b, outfitOf(b))), here)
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
