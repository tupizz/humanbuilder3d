/** Command transitions on Mind at 60 Hz. Positions in metres, angles in degrees. */
import { Mind } from '../../src/human/mind.ts'
import { bone } from '../../src/body/skeleton.ts'
import { forward } from '../../src/body/pose.ts'
import { here } from '../../src/motion/analyse.ts'
import { deg, wrap } from '../../src/motion/real/legs.ts'
import { createPerson, type Person } from '../../src/person/person.ts'
import { measure } from '../../src/person/measure.ts'
import { distance, type Vec3 } from '../../src/person/vec.ts'

export const runners = [3, 7, 11, 19, 23]
export const bodies = [...runners, 26].map(s => createPerson(s)).concat(
  createPerson(34, { sex: 0, age: 26, height: 1.4 }), createPerson(35, { sex: 1, age: 26, height: 2.08 }))
export const target = (angle: number, r = 3, y = 1.42): Vec3 => [r * Math.sin(angle * deg), y, r * Math.cos(angle * deg)]
const left = bone('hand_l'), right = bone('hand_r')
function actor(p: Person) {
  const m = measure(p), a = new Mind(p, m, {}, here)
  const hands = () => {
    const { position } = forward(m.rest as Vec3[], a.pose(1).pose)
    return [position[left], position[right]]
  }
  const high = () => Math.max(...hands().map(h => h[1])) / p.height
  return { a, hands, high }
}
function wait(a: Mind, ticks: number) {
  for (let i = 0; i < ticks; i++) a.tick()
}

export function finish(seed: number) {
  const p = createPerson(seed), rows = []
  for (const z of [6, 10, 15]) {
    const start = () => {
      const { a } = actor(p)
      const job = a.do('run', { to: [0, 0, z] })
      return { a, job }
    }
    const reference = start()
    for (let t = 0; t < 900 && reference.job.status === 'running'; t += 25) {
      const { a } = start()
      wait(a, t)
      const from = a.at[2]
      const job = a.do('wave', {})
      wait(a, 402)
      rows.push({ seed, z, t, from, end: a.at[2], state: a.doing, speed: a.speed, wave: job.status })
      wait(reference.a, 25)
    }
  }
  return rows
}

export function nearby(p: Person) {
  const rows = []
  for (const r of [0, 0.05, 0.1, 0.2, 0.3, 0.4]) for (const azimuth of r ? [0,45,90,135,180,225,270,315] : [0,180]) {
    const y = r ? 1.42 : azimuth ? 0 : 3
    const { a, high } = actor(p)
    a.do('point', { to: target(azimuth, r, y) })
    let turn = 0, last = 0, late = 0
    for (let t = 0; t < 360; t++) {
      a.tick()
      const step = Math.abs(wrap(a.facing - last)) / deg
      turn += step
      if (t >= 300) late += step
      last = a.facing
    }
    const q = a.pose(1).pose.rotations
    const curl = Math.max(...['l','r'].map(s => 2 * Math.acos(Math.min(1, Math.abs(q[bone('middle_02_' + s)][3]))) / deg))
    rows.push({ seed: p.seed, r, azimuth, y, turn, late, high: high(), curl })
  }
  return rows
}

export function depart(p: Person) {
  const rows = []
  for (const order of ['walk', 'run', 'wave'] as const) {
    const peak = (waving: boolean) => {
      const { a, hands } = actor(p)
      if (waving) a.do('wave', {})
      wait(a, 90)
      if (order === 'run') a.do('run', {})
      else a.do(waving ? order : 'walk', { speed: 1.3 })
      let prev = hands()[0], jump = 0
      for (let t = 0; t < 150; t++) {
        a.tick()
        const h = hands()[0]
        jump = Math.max(jump, distance(h, prev))
        prev = h
      }
      return jump
    }
    const normal = peak(false), wave = peak(true)
    rows.push({ seed: p.seed, order, normal, wave, excess: wave - normal })
  }
  return rows
}

export function redirect(p: Person) {
  return [12, 22, 32].map(t => {
    const { a, high } = actor(p), to = { at: target(150) }
    a.do('point', { to })
    wait(a, t)
    to.at = target(0)
    const start = Math.abs(a.facing) / deg
    let away = 0, premature = 0
    for (let i = 0; i < 300; i++) {
      a.tick()
      const error = Math.abs(a.facing) / deg
      away = Math.max(away, error - start)
      if (error > 35) premature = Math.max(premature, high())
    }
    return { seed: p.seed, t, start, away, premature, end: Math.abs(a.facing) / deg, high: high() }
  })
}

export function knees(p: Person) {
  const control = actor(p), wave = actor(p)
  control.a.do('walk', { speed: 1.3 })
  wave.a.do('wave', { speed: 1.3 })
  for (const { a } of [control, wave]) {
    wait(a, 117)
    a.do('crouch', {})
  }
  let gap = 0, jump = 0, lower = -1, rest = 0, prev = wave.hands()
  for (let t = 0; t < 280; t++) {
    control.a.tick()
    wave.a.tick()
    const a = control.hands(), b = wave.hands()
    if (control.a.doing === 'crouch' && lower < 0) lower = t
    if (lower >= 0) for (let i = 0; i < 2; i++) {
      jump = Math.max(jump, distance(prev[i], b[i]))
      if (t >= lower + 30) gap = Math.max(gap, distance(a[i], b[i]))
      if (t >= lower + 75) rest = Math.max(rest, distance(a[i], b[i]))
    }
    prev = b
  }
  return { seed: p.seed, lower, gap, rest, jump }
}

if (import.meta.main) {
  const cases = { finish: () => runners.flatMap(finish), nearby: () => bodies.flatMap(nearby),
    depart: () => bodies.flatMap(depart), redirect: () => bodies.flatMap(redirect), knees: () => bodies.map(knees) }
  const name = process.argv[2] as keyof typeof cases
  console.log(JSON.stringify(cases[name]()))
}
