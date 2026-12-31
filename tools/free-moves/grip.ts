/** node tools/free-moves/grip.ts [seed] [load]
 * Whole actions through Mind at 60 Hz. Keep the tick across each change of order. */
import { copied, type Pose } from '../../src/body/pose.ts'
import { BONES } from '../../src/body/skeleton.ts'
import type { Actions, Job } from '../../src/human/act.ts'
import { Mind } from '../../src/human/mind.ts'
import { here } from '../../src/motion/analyse.ts'
import { measure } from '../../src/person/measure.ts'
import { createPerson, type Person } from '../../src/person/person.ts'
import { angle, box, digits } from './transitions.ts'

// Widths in cm at the limit reported by a rejected 2 m box of the same height and depth.
const limits = [[2, 82], [3, 106], [8, 100], [13, 105], [34, 65], [1, 97], [5, 73], [7, 93], [11, 98], [21, 99], [17, 59], [18, 99]]
export const subjects = limits.map(([seed, width], i) => ({
  person: createPerson(seed, seed === 17 ? { sex: 0, age: 26, height: 1.5 } : seed === 18 ? { sex: 1, age: 26, height: 2.05 } : {}),
  width, side: i % 2 ? 'left' as const : 'right' as const,
}))
export const loads = ['box', 'shallow', 'wide', 'tin', 'shoulder'] as const
type Load = typeof loads[number] | 'direct'
type Phase = 'take' | 'walk' | 'stop' | 'put'
export function order({ width, side }: typeof subjects[number], load: Load): Actions['take'] {
  switch (load) {
    case 'shallow': return { thing: { size: [0.32, 0.09, 0.18], mass: 3 } }
    case 'wide': return { thing: { size: [(width - 1) / 100, 0.24, 0.28], mass: 3 } }
    case 'shoulder': return { thing: box, to: 'shoulder', side }
    case 'tin': return { thing: { size: [0.08, 0.12, 0.08], mass: 1 }, to: 'hand', side }
    default: return { thing: box, to: 'belly' }
  }
}

type Observe = (mind: Mind, pose: Pose, phase: Phase, frame: number) => void
export function cycle(person: Person, how: Actions['take'], walk: boolean, observe?: Observe) {
  const mind = new Mind(person, measure(person), {}, here)
  let last = copied(mind.pose(1).pose)
  function run(phase: Phase, job: Job, count?: number) {
    let ticks = 0, jump = 0, finger = '', frame = 0
    while (job.status === 'running' && ticks < (count ?? 900)) {
      mind.tick()
      const pose = mind.pose(1).pose
      for (const k of digits) {
        const by = angle(last.rotations[k], pose.rotations[k])
        if (!Number.isFinite(by)) throw Error(`Invalid ${BONES[k]} on ${phase} tick ${ticks}`)
        if (by > jump) { jump = by; finger = BONES[k]; frame = ticks }
      }
      observe?.(mind, pose, phase, ticks)
      last = copied(pose)
      ticks++
    }
    if (job.error) throw job.error
    if (count ? ticks !== count || mind.speed < 0.2 : !ticks || job.status !== 'done')
      throw Error(`Seed ${person.seed} did not complete ${phase} in ${ticks} ticks`)
    if (!!mind.has !== (phase !== 'put')) throw Error(`Unexpected load after ${phase}`)
    return { phase, ticks, jump, finger, frame }
  }
  const peaks = [run('take', mind.do('take', how))]
  if (walk) peaks.push(run('walk', mind.do('walk', {}), 90), run('stop', mind.do('stop', {})))
  peaks.push(run('put', mind.do('put', {})))
  return peaks
}

if (import.meta.main) {
  for (const s of subjects) for (const load of [...loads, 'direct'] as const) {
    const { person: { seed, sex, height } } = s
    if ((process.argv[2] && seed !== Number(process.argv[2])) || (process.argv[3] && load !== process.argv[3])) continue
    const how = order(s, load)
    const cpu = process.threadCpuUsage()
    const peaks = cycle(s.person, how, load !== 'direct')
    const { user, system } = process.threadCpuUsage(cpu)
    console.log(JSON.stringify({ seed, sex, height, load, how, peaks, cpuUs: user + system }))
  }
}
