/** Coordinate descent over the shape constants of the walk, against the measured angles and the floor. */
import { createPerson } from '../src/person/person.ts'
import { measure } from '../src/person/measure.ts'
import { sample } from '../src/motion/analyse.ts'
import { createRig } from '../src/motion/solver.ts'
import { SHAPE } from '../src/motion/walk.ts'

const people = [1, 0].map((sex) => {
  const person = createPerson(1, { sex, age: 30, fat: sex ? 0.2 : 0.29 })
  return { person, rig: createRig(measure(person)) }
})

function score(count: number) {
  let total = 0
  for (const { person, rig } of people)
    for (const speed of [0.88, 1.26, 1.58]) {
      const r = sample(rig, person, speed, count)
      const broken = Math.max(0, r.slide - 0.004) + Math.max(0, -r.lowest - 0.002) + Math.max(0, r.miss - 0.006)
      total += r.rmsd.hip / 7 + r.rmsd.knee / 5.5 + r.rmsd.ankle / 3.5 + 0.15 * (r.worst.hip + r.worst.knee + r.worst.ankle) + broken * 300
    }
  return total / 6
}

const steps: Record<keyof typeof SHAPE, number> = { lead: 0.03, strike: 3, strikeSpeed: 2, tilt: 2, tiltSpeed: 1, flat: 0.04, support: 3 }
const end = Date.now() + (Number(process.argv[2]) || 330) * 1000
let best = score(40)
console.log('start', best.toFixed(3))
for (let size = 1; size > 0.2 && Date.now() < end; ) {
  let moved = false
  for (const key of Object.keys(steps) as (keyof typeof SHAPE)[]) {
    for (const sign of [1, -1]) {
      if (Date.now() > end) break
      const before = SHAPE[key]
      SHAPE[key] = before + sign * steps[key] * size
      const value = score(40)
      if (value < best - 0.005) {
        best = value
        moved = true
        console.log(best.toFixed(3), JSON.stringify(SHAPE))
        break
      }
      SHAPE[key] = before
    }
  }
  if (!moved) size /= 2
}
console.log('best', best.toFixed(3), JSON.stringify(SHAPE))
for (const { person, rig } of people)
  for (const speed of [0.88, 1.26, 1.58]) {
    const r = sample(rig, person, speed, 100)
    console.log(`sex ${person.sex} speed ${speed}`)
    for (const k of ['hip', 'knee', 'ankle'] as const) console.log(`  ${k} ${r[k].filter((_, i) => i % 5 === 0).map((v) => v.toFixed(0)).join(' ')} rmsd ${r.rmsd[k].toFixed(1)} worst ${r.worst[k].toFixed(1)}`)
    console.log(`  slide ${(r.slide * 1000).toFixed(1)} lowest ${(r.lowest * 1000).toFixed(1)} miss ${(r.miss * 1000).toFixed(1)} pelvis ${(r.pelvisRange[0] * 1000).toFixed(0)} mm`)
  }
