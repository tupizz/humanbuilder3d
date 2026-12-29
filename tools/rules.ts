/** node tools/rules.ts [body,body] [engine]: which movement of somebody on the page, or of our engine alone, fails which rule, with the worst value and where. */
import { measure } from '../src/person/measure.ts'
import { createPerson } from '../src/person/person.ts'
import { engine, moves, posed, record } from '../src/motion/analyse.ts'
import { failed, judge, seam } from '../src/motion/rules.ts'
import { FIVE, SCENES } from '../src/motion/scenarios.ts'
import { createRig } from '../src/motion/solver.ts'

const make = (process.argv[3] === 'engine' ? engine : moves) as typeof moves
for (const name of process.argv[2]?.split(',') ?? Object.keys(FIVE)) {
  const person = createPerson(1, FIVE[name as keyof typeof FIVE]), rig = createRig(measure(person))
  for (const { script, stretches } of SCENES) {
    const moments = record(rig, person, script, Math.max(...Object.values(stretches).map((s) => s.to!)), 60, make)
    for (const [movement, stretch] of Object.entries(stretches)) {
      const bad = failed(judge(rig, posed(moments), { ...stretch, ground: (x, z) => moments.mover.ground(x, z) }))
      console.log(name.padEnd(6), movement.padEnd(15), bad.map((f) => `${f.check} ${f.value.toFixed(1)} (${f.at})`).join(' | ') || 'ok')
    }
  }
  for (const action of ['walk', 'run'] as const) {
    const s = seam(rig, posed(record(rig, person, [{ at: 0.3, command: { action } }], 8.5, 240, make).slice(5 * 240)))
    console.log(name.padEnd(6), `${action} seam`.padEnd(15), Object.entries(s).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' | '))
  }
}
