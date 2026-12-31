/** Compare both complete journeys. The old planner already uses Fukuchi, including in flight. */
import { writeFileSync } from 'node:fs'
import { bone } from '../../src/body/skeleton.ts'
import { Known } from '../../src/motion/real/known.ts'
import { engine, known, mobile, moves, posed, record, slide, type Moment } from '../../src/motion/analyse.ts'
import { judge, seam } from '../../src/motion/rules.ts'
import { createRig } from '../../src/motion/solver.ts'
import { measure } from '../../src/person/measure.ts'
import { createPerson } from '../../src/person/person.ts'

export const runner = createPerson(3, { sex: 1, height: 1.76, age: 30, fat: 0.19 })
const rig = createRig(measure(runner))
export function journey(speed: number, make: typeof moves | typeof engine, fps = 60) {
  return record<ReturnType<typeof make>>(rig, runner, [{ at: 0.5, command: { action: 'run', speed } }, { at: 10, command: { action: 'stop' } }], 17, fps, make)
}

function measures(film: Moment[]) {
  const steady = film.slice(7 * 60, 10 * 60), strikes = steady.filter(({ frame }, i) => i && frame.contact.l && !steady[i - 1].frame.contact.l)
  const first = strikes[0].frame, last = strikes.at(-1)!.frame, stride = (last.time - first.time) / (strikes.length - 1)
  const avg = (read: (m: Moment) => number) => steady.reduce((s, m) => s + read(m), 0) / steady.length
  const hip = bone('pelvis'), chest = bone('neck_01')
  const lean = avg(({ frame: { world: { position: p } } }) => Math.atan2(p[chest][2] - p[hip][2], p[chest][1] - p[hip][1]) * 180 / Math.PI)
  const end = film.at(-1)!.frame
  return {
    speed: (last.com[2] - first.com[2]) / (last.time - first.time), cadence: 120 / stride, stride: (last.com[2] - first.com[2]) / (strikes.length - 1),
    contact: avg(({ frame }) => Number(frame.contact.l) + Number(frame.contact.r)) * stride / 2,
    lean, knee: Math.max(...steady.map(m => m.leg.l.knee)), slideMM: slide(film) * 1000, end: end.state, endSpeed: end.speed,
    checks: judge(rig, posed(film), { like: 'run', still: { start: true, end: true } }),
  }
}

if (import.meta.main) {
  const results = [], trial = mobile(Known.running(known.curves))
  for (const speed of [2.5, 3.5, 4.5]) for (const make of [moves, engine, trial]) {
    const result = { speedAsked: speed, name: make === moves ? 'product' : make === engine ? 'planner' : 'Fukuchi', ...measures(journey(speed, make)), seam: seam(rig, posed(record<ReturnType<typeof make>>(rig, runner, [{ at: 0, command: { action: 'run', speed } }], 13, 240, make).slice(9 * 240))) }
    const { checks, ...values } = result
    console.log(values, checks.filter(c => c.value > c.limit))
    results.push(result)
  }
  writeFileSync(process.argv[2] ?? 'out/pr/run.json', JSON.stringify(results, null, 2))
}
