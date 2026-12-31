/** Reference only. The third runner keeps the Fukuchi legs, foot contacts and timing.
 * Change only what we are comparing, the arm motion. Never load this in the library. */
import { createRig } from '../../src/motion/solver.ts'
import { measure } from '../../src/person/measure.ts'
import { known, mobile } from '../../src/motion/analyse.ts'
import { Known } from '../../src/motion/real/known.ts'
import type { Rig } from '../../src/motion/solver.ts'
import type { Person } from '../../src/person/person.ts'
import type { Side } from '../../src/motion/real/legs.ts'
import { mix } from '../../src/person/person.ts'
import { readArms } from './fbx.ts'
import { inputs } from './reduce.ts'
import { runner } from './run.ts'

export function compare(dir: string, rig: Rig, person: Person) {
  const f = readArms(inputs(dir)('f_run_neutral')).slice(0, -1)
  // The left arm is furthest back at left foot contact. Align before averaging the two sides.
  const low = (s: Side) => f.reduce((k, b, i) => b[s].flex < f[k][s].flex ? i : k, 0)
  const starts = { l: low('l'), r: low('r') }
  const one = mobile(Known.running(known.curves))(rig, person)
  const run = one.gait.run, original = run.body.bind(run)
  const arm = { armFlex: 'flex', armAbd: 'abd', armRot: 'rot', elbow: 'elbow' } as const
  run.body = (name: string, phase: number, swing: number, side: Side) => {
    const key = arm[name as keyof typeof arm]
    if (!key) return original(name, phase, swing, side)
    const x = (phase - Math.floor(phase)) * f.length, i = Math.floor(x)
    const at = (k: number) => (f[(k + starts.l) % f.length].l[key] + f[(k + starts.r) % f.length].r[key]) / 2
    return mix(at(i), at(i + 1), x - i)
  }
  return one
}

if (import.meta.main) {
  const one = compare(process.argv[2], createRig(measure(runner)), runner)
  one.command({ action: 'run', speed: 3.5 })
  for (let i = 0; i < 480; i++) one.advance(1 / 60)
  console.log(one.current.speed, one.current.angles.l!.arm)
}
