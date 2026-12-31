import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { figure } from '../preview/subjects/learned.ts'
import { known, mobile, record } from '../../src/motion/analyse.ts'
import { Known } from '../../src/motion/real/known.ts'
import { createRig } from '../../src/motion/solver.ts'
import { sensor } from './clothing.ts'
import { sample, starts } from './check.ts'

export function hands(index: number, every: number) {
  const person = sample[index], body = figure(person), check = sensor(body)
  const rig = createRig(body.measures), make = mobile(Known.running(known.curves))
  const cases = starts.map((start, n) => {
    const speed = [2.5, 3.5, 4.5][(index + n) % 3], stop = start + 6 + n * 2 / 60
    const film = record(rig, person, [{ at: start, command: { action: 'run', speed } }, { at: stop, command: { action: 'stop' } }], stop + 7, 60, make)
    const hit = { skin: 0, shirt: 0, trousers: 0 }, depth = { ...hit }, at = { ...hit }
    let count = 0
    // Stagger the ticks across trials. Set every to 1 for a per-frame trace.
    for (let i = n * 7 % every; i < film.length; i += every) {
      const both = check(film[i].frame.world)
      count++
      for (const k of ['skin', 'shirt', 'trousers'] as const) {
        const mm = Math.max(both[0][k], both[1][k])
        if (mm > 0) hit[k]++
        if (mm > depth[k]) depth[k] = mm, at[k] = i / 60
      }
    }
    return { start, stop, speed, count, hit, depth, at }
  })
  return { index, every, cases }
}

if (import.meta.main) {
  mkdirSync('out/hands', { recursive: true })
  const path = (i: number) => 'out/hands/' + i + '.json'
  if (process.argv[2] === 'summary') {
    const rows: ReturnType<typeof hands>[] = sample.map((_, i) => JSON.parse(readFileSync(path(i), 'utf8')))
    const cases = rows.flatMap(row => row.cases)
    for (const key of ['skin', 'shirt', 'trousers'] as const) {
      console.log(key, cases.reduce((n, c) => n + c.count, 0), cases.reduce((n, c) => n + c.hit[key], 0), Math.max(...cases.map(c => c.depth[key])))
    }
    writeFileSync('out/pr/hands.json', JSON.stringify(rows))
  } else {
    const i = Number(process.argv[2])
    writeFileSync(path(i), JSON.stringify(hands(i, Number(process.argv[3] ?? 30))))
    console.log('Checked', i)
  }
}
