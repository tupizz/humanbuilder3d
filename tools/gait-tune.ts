/** Coordinate descent over the shape constants of the walk, against the measured angles and the floor. */
import { readFileSync, writeFileSync } from 'node:fs'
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
      const broken = Math.max(0, r.slide - 0.004) + Math.max(0, -r.lowest - 0.002) * 3 + Math.max(0, r.miss - 0.006)
      total += r.rmsd.hip / 7 + r.rmsd.knee / 5.5 + r.rmsd.ankle / 3.5 + 0.15 * (r.worst.hip + r.worst.knee) + 0.3 * r.worst.ankle + broken * 300
    }
  return total / 6
}

/** step and the range a person could plausibly walk in */
const search: Record<keyof typeof SHAPE, [number, number, number]> = {
  lead: [0.02, 0.22, 0.33],
  strike: [2, 6, 13],
  strikeSpeed: [1.5, 0, 4],
  flat: [0.03, 0.12, 0.24],
  heelOff: [0.04, 0.24, 0.45],
  rise: [8, 10, 55],
  carry: [0.03, 0.5, 0.62],
  support: [2, -5, 3],
}
const end = Date.now() + (Number(process.argv[2]) || 330) * 1000
let best = score(40)
console.log('start', best.toFixed(3))
for (let size = 1; size > 0.2 && Date.now() < end; ) {
  let moved = false
  for (const key of Object.keys(search) as (keyof typeof SHAPE)[]) {
    for (const sign of [1, -1]) {
      if (Date.now() > end) break
      const before = SHAPE[key]
      const [step, low, high] = search[key]
      SHAPE[key] = Math.min(high, Math.max(low, before + sign * step * size))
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

// the winner goes back into the code, so the tests and pictures that follow use it
const path = new URL('../src/motion/walk.ts', import.meta.url)
let source = readFileSync(path, 'utf8')
for (const [key, value] of Object.entries(SHAPE)) source = source.replace(new RegExp(`^  ${key}: [-0-9.]+,$`, 'm'), `  ${key}: ${Math.round(value * 1000) / 1000},`)
writeFileSync(path, source)
