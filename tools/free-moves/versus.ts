/** The same orders with two sets of reduced files, side by side on one clock.
 * node tools/free-moves/versus.ts <one folder> <its name> <the other> <its name> <wave|talk|listen|point> [film|sheet|numbers] */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readGesture, type Action } from '../../src/motion/real/gestureFile.ts'
import { rotate } from '../../src/body/quat.ts'
import { bone } from '../../src/body/skeleton.ts'
import { deg } from '../../src/motion/real/legs.ts'
import { dot, normalize, sub, type Vec3 } from '../../src/person/vec.ts'
import { writePng } from '../preview/png.ts'
import { label, sheet } from '../preview/sheet.ts'
import { body, clayViews, LEAD, played, type Moment } from './beside.ts'
import { film } from './film.ts'
import { fingertip } from './sight.ts'

const [, , one, oneName, other, otherName, what, mode = 'film'] = process.argv
const action: Action = what === 'listen' ? 'talk' : what as Action, width = 220, height = 300
const places: Vec3[] = [[2.6, 1.6, 4], [0.3, 1.2, 4], [1.5, 0.5, 3]]
const orders: [order: { to?: Vec3; turn?: number; width?: number; side?: string }, seconds: number, stop?: number][] = what === 'wave' ? [[{ width: 1, side: 'right' }, 9], [{ width: 0, side: 'right' }, 9]] :
  what === 'point' ? places.map(to => [{ to }, 4, 2.4]) : what === 'talk' ? [[{ turn: 0 }, 44]] : [[{ turn: 1 }, 18]]
const read = (dir: string) => {
  const file = readGesture(action, JSON.parse(readFileSync(join(dir, action + '.json'), 'utf8')))
  return orders.map(([order, seconds, stop]) => played(file, action, order, seconds, stop))
}
const sides = [read(one), read(other)], names = [oneName, otherName]
const at = (n: number, i: number) => sides.flatMap((side, k) => {
  const pair = clayViews(side[n][i], names[k], width, height)
  label(pair[1], Math.max(0, (i + 1 - LEAD) / 60).toFixed(2), 8, 8, 2)
  return pair
})

const place = (m: Moment, name: string) => m.world.position[bone(name)]
const facing = (m: Moment, name: string) => { const [x, , z] = rotate(m.world.rotation[bone(name)], [0, 0, 1]); return Math.atan2(x, z) / deg }
const apart = (a: Vec3, b: Vec3) => Math.acos(Math.min(1, dot(normalize(a), normalize(b)))) / deg
/** Read from where the bones end up, so it holds for either set of files. */
function numbers(film: Moment[], order: { to?: Vec3 }) {
  const rest = film[LEAD - 1], first = film[LEAD]
  if (!order.to) {
    const high = (['l', 'r'] as const).map(s => Math.max(...film.map(m => {
      const a = place(m, 'upperarm_' + s), arm = body.measures.length.upperArm + body.measures.length.forearm
      return 1 + (place(m, 'hand_' + s)[1] - a[1]) / arm
    })))
    const yaw = film.map(m => facing(m, 'head') - facing(rest, 'head')), nod = film.map(m => rotate(m.world.rotation[bone('head')], [0, 0, 1])[1])
    return { 'wrist rise left': high[0], 'wrist rise right': high[1], 'head turn': Math.max(...yaw) - Math.min(...yaw), 'head nod': (Math.asin(Math.max(...nod)) - Math.asin(Math.min(...nod))) / deg }
  }
  const { to } = order, still = film[LEAD + 130], tip = fingertip(body, 'l')(body.pose(still.pose).positions), eye = place(still, 'eye_l'), head = place(first, 'head')
  const aside = Math.atan2(to[0] - head[0], to[2] - head[2]) / deg, move = (name: string) => facing(still, name) - facing(first, name)
  const speed = film.slice(1).map((m, i) => Math.hypot(...sub(place(m, 'hand_l'), place(film[i], 'hand_l'))) * 60)
  const upper = sub(place(still, 'lowerarm_l'), place(still, 'upperarm_l')), lower = sub(place(still, 'hand_l'), place(still, 'lowerarm_l'))
  return {
    'target aside': aside, 'head turn': move('head'), 'share of head': (move('head') - move('pelvis')) / aside, 'chest on pelvis': move('spine_03') - move('pelvis'), elbow: apart(upper, lower),
    'finger off target': apart(sub(place(still, 'index_03_l'), place(still, 'index_01_l')), sub(to, tip)), 'eye to tip off target': apart(sub(tip, eye), sub(to, eye)),
    'hand sets off': (speed.findIndex((v, i) => i > LEAD && v > 0.05) - LEAD) / 60, 'top speed': Math.max(...speed),
  }
}
if (mode === 'numbers') {
  for (const [k, side] of sides.entries()) side.forEach((film, n) => console.log(names[k], JSON.stringify(orders[n][0]), Object.entries(numbers(film, orders[n][0])).map(([a, b]) => `${a} ${b.toFixed(2)}`).join(', ')))
  process.exit()
}
const every = mode === 'sheet' ? Number(process.argv[8] ?? 30) : 2
const moments = sides[0].flatMap((film, n) => Array.from({ length: Math.floor((film.length - 10) / every) }, (_, k) => [n, 10 + k * every] as const))
if (mode === 'sheet') {
  const rows = moments.map(([n, i]) => at(n, i)), columns = Number(process.argv[9] ?? 2), lines = []
  for (let i = 0; i < rows.length; i += columns) lines.push(rows.slice(i, i + columns).flat())
  const p = sheet(lines)
  writePng(`out/look/versus-${what}.png`, p.width, p.height, p.rgb)
} else await film('rocketbox-vs-people-' + what, moments.length, i => sheet([at(...moments[i])]), 30)
