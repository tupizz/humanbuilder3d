/**
 * node tools/life-film.ts [wait|turn|before] [--cast 0] [--sheet from,every,count]
 *   wait     twenty seconds of three people waiting, nothing happens       out/life/wait-0.mp4
 *   turn     a ball rolls behind them to one side, then to the other        out/life/turn-0.mp4
 *   before   the same seconds of the engine alone                         out/life/before-0.mp4
 * --sheet writes one picture of frames in order instead: seconds of the first, ticks between two, how many.
 */
import { mkdirSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { breaths } from '../src/body/breath.ts'
import { rotate } from '../src/body/quat.ts'
import { bone } from '../src/body/skeleton.ts'
import { RADIUS } from '../src/life/ball.ts'
import { cast } from '../src/life/cast.ts'
import { Waiting } from '../src/life/waiting.ts'
import { ball, film, fitted } from './life-clay.ts'
import { writePng } from './preview/png.ts'
import { render, type Picture } from './preview/raster.ts'
import { label, sheet } from './preview/sheet.ts'
import { clay, figure } from './preview/subjects/learned.ts'

const { values, positionals } = parseArgs({ allowPositionals: true, options: { cast: { type: 'string', default: '0' }, sheet: { type: 'string' }, azimuth: { type: 'string', default: '12' }, zoom: { type: 'string', default: '2.6' } } })
const kind = positionals[0] ?? 'wait'
const taps: [number, number, number][] = kind === 'turn' ? [[1, -1.2, -1.5], [8.5, 1.5, -1.2]] : []
const [length, every] = kind === 'turn' ? [15, 4] : [20, 4]

const members = cast(Number(values.cast)), bodies = members.map((m) => figure(m.person)), air = bodies.map((b) => breaths(b.joined, b.rest, b.person))
const waiting = new Waiting(members, kind !== 'before', undefined, bodies.map(fitted))
const draw = (i: number) => {
  const { frame, spot } = waiting.people[i], { positions } = bodies[i].pose(frame.pose), sin = Math.sin(spot.turn), cos = Math.cos(spot.turn)
  // as in the page, each shape a whole breath in and the person made half way
  for (const [shape, at] of [[air[i].belly, 'spine_01'], [air[i].ribs, 'spine_03']] as const) shape.ids.forEach((v, n) => {
    const d = rotate(frame.world.rotation[bone(at)], [shape.delta[n * 6], shape.delta[n * 6 + 1], shape.delta[n * 6 + 2]])
    for (let k = 0; k < 3; k++) positions[v * 3 + k] += (d[k] * frame.breath) / 2
  })
  for (let k = 0; k < positions.length; k += 3) {
    const x = positions[k], z = positions[k + 2]
    positions[k] = spot.x + x * cos + z * sin
    positions[k + 2] = spot.z - x * sin + z * cos
  }
  return clay(positions)
}
for (let i = 0; i < 360; i++) waiting.step()

const picture = (seconds: number): Picture => {
  const b = waiting.ball.at
  const size = values.sheet ? { width: 330, height: 460 } : { width: 660, height: 620 }
  const p = render([...waiting.people.flatMap((_, i) => draw(i)), ball(b[0], RADIUS, b[1])], { azimuth: Number(values.azimuth), elevation: 6, target: [0, 0.86, 0], span: Number(values.zoom) }, { ...size, supersample: 1 })
  label(p, seconds.toFixed(2), 8, 8, 2)
  return p
}

mkdirSync('out/life', { recursive: true })
const pictures: Picture[] = []
const [from, gap, count] = values.sheet ? values.sheet.split(',').map(Number) : [0, every, Math.ceil((length * 60) / every)]
for (let i = 0; pictures.length < count; i++) {
  if (i >= from * 60 && Math.round(i - from * 60) % gap === 0) pictures.push(picture(i / 60))
  while (taps.length && taps[0][0] <= i / 60) waiting.roll(taps[0][1], taps.shift()![2])
  waiting.step()
  for (const p of waiting.people) if (p.life?.began) console.log((i / 60).toFixed(2), p.id, p.life.now.resting, p.life.now.looking, '-', p.life.began)
}
if (values.sheet) {
  const rows: Picture[][] = []
  for (let i = 0; i < pictures.length; i += 5) rows.push(pictures.slice(i, i + 5))
  const s = sheet(rows)
  writePng(`out/life/${kind}-${values.cast}.png`, s.width, s.height, s.rgb)
} else film(`out/life/${kind}-${values.cast}.mp4`, pictures, 15)
