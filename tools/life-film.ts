/**
 * node tools/life-film.ts [wait|turn|before] [--cast 0] [--sheet from,every,count]
 *   wait     one minute of three people waiting, at four times the speed    out/life/wait.mp4
 *   turn     a ball rolls behind them to one side, then to the other        out/life/turn.mp4
 *   before   the same minute of the engine alone                           out/life/before.mp4
 * --sheet writes one picture of frames in order instead: seconds of the first, ticks between two, how many.
 */
import { mkdirSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { RADIUS } from '../src/life/ball.ts'
import { cast } from '../src/life/cast.ts'
import { here } from '../src/motion/analyse.ts'
import { Waiting } from '../src/life/waiting.ts'
import { ball, figure, film } from './life-clay.ts'
import { writePng } from './preview/png.ts'
import { render, type Picture } from './preview/raster.ts'
import { label, sheet } from './preview/sheet.ts'

const { values, positionals } = parseArgs({ allowPositionals: true, options: { cast: { type: 'string', default: '0' }, sheet: { type: 'string' }, azimuth: { type: 'string', default: '12' }, zoom: { type: 'string', default: '2.6' } } })
const kind = positionals[0] ?? 'wait'
const taps: [number, number, number][] = kind === 'turn' ? [[1, -1.2, -1.5], [8.5, 1.5, -1.2]] : []
const [length, every] = kind === 'turn' ? [15, 3] : [60, 12]

const waiting = new Waiting(cast(Number(values.cast)), kind !== 'before', undefined, here)
const draw = waiting.people.map((p, i) => figure(p.person, p.spot, [0.8, 0.95, 1.1][i]))
for (let i = 0; i < 360; i++) waiting.step()

const picture = (seconds: number): Picture => {
  const b = waiting.ball.at
  const size = values.sheet ? { width: 330, height: 460 } : { width: 540, height: 720 }
  const p = render([...waiting.people.flatMap((p, i) => draw[i](p.frame)), ball(b[0], RADIUS, b[1])], { azimuth: Number(values.azimuth), elevation: 6, target: [0, 0.86, 0], span: Number(values.zoom) }, { ...size, supersample: 1 })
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
  writePng(`out/life/${kind}-sheet.png`, s.width, s.height, s.rgb)
} else film(`out/life/${kind}.mp4`, pictures, 20)
