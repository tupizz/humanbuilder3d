/** Whole gestures at 60 Hz. Keep timing, worst frame and camera-independent contact checks per order. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { bone } from '../../src/body/skeleton.ts'
import { judge } from '../../src/motion/rules.ts'
import { here } from '../../src/motion/analyse.ts'
import { move } from '../../src/motion/moves.ts'
import { createRig } from '../../src/motion/solver.ts'
import { figure } from '../preview/subjects/learned.ts'
import { findings, sample, starts } from './check.ts'
import { sensor } from './clothing.ts'
import type { Request } from '../../src/motion/real/gesture.ts'
import type { Frame } from '../../src/motion/mover.ts'

const dense = process.argv[2] === 'dense'
const pointOnly = !dense && process.env.POINT_ONLY === '1'
const stride = dense ? 1 : Number(process.env.EVERY ?? 24), dir = 'out/' + (pointOnly ? 'point-' : '') + (stride ? 'dressed' : 'joints')
const path = (i: number) => dir + '/' + i + '.json'
const actions = ['small', 'broad', 'walk', 'point', 'talk'] as const
const names = actions.filter(name => !pointOnly || name === 'point')
function survey(index: number, select?: { name: typeof names[number]; start: number }) {
  const p = sample[index], f = figure(p), rig = createRig(f.measures)
  const dressed = stride ? sensor(f) : undefined
  return starts.flatMap((start, n) => names.filter(name => !select || (select.name === name && select.start === n)).map(name => {
    const one = move(rig, p, here), side = n % 2 ? 'l' : 'r'
    const order: Request = name === 'talk' ? { action: 'talk' } : name === 'point' ? { action: 'point', to: () => [side === 'l' ? 2.3 : -2.3, 0.6 + (n % 5) * 0.45, 4] } :
      { action: 'wave', side, width: name === 'small' ? 0 : 1, speed: name === 'walk' ? 1.31 : undefined }
    const begin = Math.round(start * 60), stop = begin + (name === 'walk' ? 270 : name === 'talk' ? 247 : name === 'point' ? 110 : 150) + (n * 13 % 61)
    const film: Frame[] = [], count = stop + (name === 'walk' ? 300 : 86)
    const inside = { skin: 0, shirt: 0, trousers: 0 }, mm = { ...inside }, at = { ...inside }
    // A second mover receives only the locomotion. It separates gesture faults from an
    // existing walk or an idle hand touching a trouser leg after a gesture has ended.
    const control = move(rig, p, here)
    let tested = 0, footDifference = 0, newHits = 0
    for (let i = 0; i < count; i++) {
      if (i === begin) {
        one.command(order)
        if (name === 'walk') control.command({ action: 'walk', speed: 1.31 })
        else control.command({ action: 'stop' })
      }
      if (i === stop) { one.command({ action: 'stop' }); control.command({ action: 'stop' }) }
      const breathe = { breath: { depth: 1, phase: (i / 240 + index / 24) % 1 } }
      const frame = one.advance(1 / 60, breathe), without = control.advance(1 / 60, breathe)
      for (const k of ['foot_l', 'foot_r', 'ball_l', 'ball_r']) {
        const a = frame.world.position[bone(k)], b = without.world.position[bone(k)]
        footDifference = Math.max(footDifference, 1000 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]))
      }
      film.push(frame)
      if (dressed && (i + n * 7) % stride === 0) {
        const a = dressed(frame.world)
        tested++
        if (a.some(hit => Math.max(hit.skin, hit.shirt, hit.trousers) > 0)) {
          const before = dressed(without.world)
          if (a.some((hit, s) => hit.skin > before[s].skin || hit.shirt > before[s].shirt || hit.trousers > before[s].trousers)) newHits++
        }
        for (const k of ['skin', 'shirt', 'trousers'] as const) {
          const value = Math.max(a[0][k], a[1][k])
          if (value > 0) inside[k]++
          if (value > mm[k]) mm[k] = value, at[k] = i
        }
      }
    }
    const checks = judge(rig, film.map(frame => ({ ...frame.world, angles: frame.angles })), { still: { end: true }, like: 'run' })
    return { index, n, name, begin, stop, count, tested, footDifference, newHits, inside, mm, at, checks, end: film.at(-1)!.state }
  }))
}
mkdirSync(dir, { recursive: true })
if (dense) {
  const cases = [
    { index: 4, start: 8, name: 'small' }, { index: 23, start: 16, name: 'broad' },
    { index: 5, start: 4, name: 'walk' }, { index: 19, start: 12, name: 'walk' },
    { index: 11, start: 9, name: 'talk' }, { index: 13, start: 0, name: 'talk' }, { index: 16, start: 17, name: 'talk' },
    { index: 0, start: 0, name: 'point' },
  ] as const
  const rows = cases.map(c => {
    const [r] = survey(c.index, c)
    const seconds = Object.fromEntries(Object.entries(r.inside).map(([k, v]) => [k, v / 60]))
    console.log(r.index, r.name, r.mm, seconds, r.newHits)
    return { ...r, seconds }
  })
  writeFileSync('out/pr/dense.json', JSON.stringify(rows, null, 2))
} else if (process.argv[2] !== 'summary') {
  const i = Number(process.argv[2])
  writeFileSync(path(i), JSON.stringify(survey(i)))
  console.log('Checked', i)
} else {
  const rows: ReturnType<typeof survey> = sample.flatMap((_, i) => JSON.parse(readFileSync(path(i), 'utf8')))
  const summary = names.map(name => {
    const group = rows.filter(c => c.name === name), worst = findings(group)
    const hands = (['skin', 'shirt', 'trousers'] as const).map(key => {
      const row = group.reduce((a, b) => a.mm[key] > b.mm[key] ? a : b)
      return { key, mm: row.mm[key], index: row.index, n: row.n, tick: row.at[key], hit: group.reduce((a, b) => a + b.inside[key], 0) }
    })
    const tested = group.reduce((a, b) => a + b.tested, 0)
    console.log(name, group.length, tested, hands.map(h => [h.key, h.hit, h.mm.toFixed(2)]), worst.filter(w => w.failed).map(w => [w.check, w.failed, w.value.toFixed(2), w.at]))
    return { name, count: group.length, tested, hands, worst, footDifference: Math.max(...group.map(c => c.footDifference)), newHits: group.reduce((sum, c) => sum + c.newHits, 0), moving: group.filter(r => r.end !== 'stand').length }
  })
  writeFileSync('out/pr/gestures.json', JSON.stringify({ commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), node: process.version, fps: 60, stride, sample, summary, rows }))
}
