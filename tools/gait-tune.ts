/**
 * Coordinate descent over the shape constants of one way of moving, against the measured joint angles, the floor
 * and the force it would take.
 *   node tools/gait-tune.ts walk|run|up|down [seconds]
 * The winner is written back into src/motion/mover.ts.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { against, groundForce, record, slide, stride } from '../src/motion/analyse.ts'
import { runCycle, stairCycle, walkCycle, type Cycle } from '../src/motion/curves.ts'
import { SHAPE, type Command } from '../src/motion/mover.ts'
import { createRig } from '../src/motion/solver.ts'
import { ground, treadFor } from '../src/motion/terrain.ts'
import { measure } from '../src/person/measure.ts'
import { createPerson } from '../src/person/person.ts'

type Mode = 'walk' | 'run' | 'up' | 'down'
type Search = Partial<Record<keyof typeof SHAPE, [step: number, low: number, high: number]>>

const people = [1, 0].map((sex) => {
  const person = createPerson(1, { sex, age: 30, fat: sex ? 0.2 : 0.29 })
  return { person, rig: createRig(measure(person)) }
})

const stairs = (direction: 'up' | 'down') => [0.146, 0.17].map((riser) => ({
  command: { action: 'stairs', direction, riser, count: 8 } as Command, seconds: 8.5, cycle: stairCycle(direction, riser), riser: direction === 'up' ? riser : -riser,
}))

const modes: Record<Mode, { cases: { command: Command; seconds: number; cycle: Cycle; riser?: number }[]; search: Search }> = {
  walk: {
    cases: [0.88, 1.26, 1.58].map((speed) => ({ command: { action: 'walk', speed }, seconds: 6, cycle: walkCycle(speed) })),
    search: {
      step: [0.04, 1.14, 1.38], pushStart: [0.02, -0.03, 0.07], pushEnd: [0.02, 0.07, 0.15], midKnee: [2, 3, 14], rise: [0.12, 0.5, 1.2],
      low: [0.02, -0.02, 0.12], strike: [0.12, 0.6, 1.5], push: [0.08, 0.6, 1.3], lean: [0.6, 0, 3], lead: [0.03, -0.1, 0.1],
      carry: [0.25, 0, 1.4], forget: [0.5, 1.4, 4], swing: [0.15, 0.3, 1.3],
    },
  },
  run: {
    cases: [2.5, 3.5].map((speed) => ({ command: { action: 'run', speed }, seconds: 8, cycle: runCycle(speed) })),
    search: { runLevel: [0.015, -0.02, 0.09], runFirst: [0.02, -0.08, 0.05], runLast: [0.03, 0.03, 0.16], runCarry: [0.25, 0, 1.4] },
  },
  up: {
    cases: stairs('up'),
    search: { upStart: [0.08, -0.1, 0.5], upRoll: [0.2, 0, 1.2], upKnee: [3, 2, 20], upTread: [0.015, -0.03, 0.04] },
  },
  down: {
    cases: stairs('down'),
    search: { downStart: [0.1, 0.35, 1.1], downKnee: [3, 2, 20], downLand: [0.2, 0.2, 1.4], downTread: [0.01, 0.02, 0.07] },
  },
}

const mode = (process.argv[2] ?? 'walk') as Mode
const { cases, search } = modes[mode]

function score(print = false) {
  let total = 0, count = 0
  for (const { person, rig } of people)
    for (const { command, seconds, cycle, riser } of cases) {
      const moments = record(rig, person, [{ at: 0.2, command }], seconds)
      count++
      if (!moments.every((m) => Number.isFinite(m.frame.com[2]) && Math.abs(m.frame.com[2]) < 60)) {
        total += 100
        continue
      }
      // on stairs, only the strides with both feet on the flight
      const flights = riser ? [{ x: 0, z: 1.5, heading: 0, riser, tread: treadFor(riser), count: 8 }] : []
      const steady = moments.slice(150)
      const whole = riser ? moments.filter((m) => m.frame.step.l.kind === mode && m.frame.step.r.kind === mode) : steady
      const r = against(stride(whole), cycle)
      const force = groundForce(rig, steady).filter((g) => g.contact)
      total += Math.max(0, slide(steady, (x, z) => ground(flights, x, z)) - 0.004) * 100 + Math.max(0, -Math.min(...steady.flatMap((m) => [m.clearance.l, m.clearance.r])) - 0.002) * 100
      total += Math.max(0, 0.15 - Math.min(...force.map((g) => g.up))) * 0.6
      for (const joint of ['thigh', 'knee', 'ankle'] as const) total += Math.max(0, 0.93 - r[joint].inside) * 8 + r[joint].rms / 25 + Math.max(0, r[joint].worst - 2) * 0.05
      if (print) console.log(`sex ${person.sex}`, JSON.stringify(command), ...(['thigh', 'knee', 'ankle'] as const).map((j) => `${j} ${Math.round(r[j].inside * 100)}% ${r[j].worst.toFixed(1)}sd`))
    }
  return total / count
}

const end = Date.now() + (Number(process.argv[3]) || 400) * 1000
let best = score()
console.log('start', best.toFixed(3))
for (let size = 1; size > 0.2 && Date.now() < end; ) {
  let moved = false
  for (const key of Object.keys(search) as (keyof typeof SHAPE)[]) {
    for (const sign of [1, -1]) {
      if (Date.now() > end) break
      const before = SHAPE[key]
      const [step, low, high] = search[key]!
      SHAPE[key] = Math.min(high, Math.max(low, before + sign * step * size))
      const value = score()
      if (value < best - 0.004) {
        best = value
        moved = true
        console.log(best.toFixed(3), key, SHAPE[key])
        break
      }
      SHAPE[key] = before
    }
  }
  if (!moved) size /= 2
}
console.log('best', best.toFixed(3))
score(true)

// only the constants of this mode, so that two searches can run at once
const path = new URL('../src/motion/mover.ts', import.meta.url)
let source = readFileSync(path, 'utf8')
for (const key of Object.keys(search) as (keyof typeof SHAPE)[]) source = source.replace(new RegExp(`^  ${key}: [-0-9.]+,$`, 'm'), `  ${key}: ${Math.round(SHAPE[key] * 1000) / 1000},`)
writeFileSync(path, source)
