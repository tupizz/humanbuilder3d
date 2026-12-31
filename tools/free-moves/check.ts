/** Run with seq 0 23 | xargs -n1 -P4 node tools/free-moves/check.ts, then pass "summary". */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createPerson, limits, mix } from '../../src/person/person.ts'
import { measure } from '../../src/person/measure.ts'
import { createRig } from '../../src/motion/solver.ts'
import { known, mobile, moves, posed, record, slide } from '../../src/motion/analyse.ts'
import { Known } from '../../src/motion/real/known.ts'
import { judge, type Finding } from '../../src/motion/rules.ts'

export const sample = Array.from({ length: 24 }, (_, i) => {
  const sex = i % 2, age = [24, 58, 35, 90, 18, 46][i % 6], range = limits(age, sex)
  const at = (k: number) => ((i * k) % 23) / 22
  return createPerson(7611 + i, {
    age, sex, height: i === 23 ? 2.08 : mix(...range.height, at(7)), fat: i === 23 ? range.fat[1] : mix(...range.fat, at(3)),
    muscle: mix(...range.muscle, at(11)), fatPattern: i === 23 ? 1 : at(5),
    proportions: { shoulders: i === 23 ? -1.5 : mix(-1.5, 1.5, at(13)), arms: mix(-2, 2, at(17)) },
  })
})
export const starts = Array.from({ length: 20 }, (_, i) => (12 + 3 * i) / 60)

function survey(index: number, current: boolean) {
  const person = sample[index], rig = createRig(measure(person))
  const make = current ? moves : mobile(Known.running(known.curves))
  return starts.map((start, n) => {
    const speed = [2.5, 3.5, 4.5][(index + n) % 3], stop = start + 6 + n * 2 / 60
    const film = record(rig, person, [{ at: start, command: { action: 'run', speed } }, { at: stop, command: { action: 'stop' } }], stop + 7, 60, make)
    const checks = judge(rig, posed(film), { like: 'run', still: { start: true, end: true } })
    const settled = film.find(m => m.frame.time > stop && m.frame.state === 'stand')?.frame.time
    return { index, start, stop, speed, elapsed: settled ? settled - stop : null, slide: slide(film) * 1000, checks }
  })
}

export function findings(rows: { checks: Finding[] }[]) {
  const all = rows.flatMap(r => r.checks)
  return Array.from(new Set(all.map(f => f.check)), check => {
    const column = all.filter(f => f.check === check), worst = column.reduce((a, b) => a.value > b.value ? a : b)
    return { ...worst, row: rows.findIndex(r => r.checks.includes(worst)), failed: column.filter(f => f.value > f.limit).length }
  })
}

if (import.meta.main) {
  const current = process.argv.includes('--current'), dir = current ? 'out/current' : 'out/free'
  const name = (i: number) => dir + '/' + i + '.json'
  mkdirSync(dir, { recursive: true })
  if (process.argv[2] !== 'summary') {
    const i = Number(process.argv[2])
    writeFileSync(name(i), JSON.stringify(survey(i, current)))
    console.log('Finished', i)
  } else {
    const rows: ReturnType<typeof survey> = sample.flatMap((_, i) => JSON.parse(readFileSync(name(i), 'utf8')))
    const summary = {
      commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), node: process.version, fps: 60,
      current, sample, completed: rows.length, notSettled: rows.filter(r => r.elapsed === null).length,
      halt: Math.max(...rows.map(r => r.elapsed ?? 0)), slide: Math.max(...rows.map(r => r.slide)), worst: findings(rows),
    }
    console.log(summary.completed, summary.notSettled, summary.halt, summary.slide)
    console.table(summary.worst)
    mkdirSync('out/pr', { recursive: true })
    writeFileSync('out/pr/' + (current ? 'current' : 'free') + '.json', JSON.stringify({ ...summary, rows }))
  }
}
