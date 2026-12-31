/** Action latency at 60 Hz. Compare with the same person still waving or stopping at the same instant. */
import { writeFileSync } from 'node:fs'
import { Mind } from '../../src/human/mind.ts'
import { measure } from '../../src/person/measure.ts'
import { bone } from '../../src/body/skeleton.ts'
import { here } from '../../src/motion/analyse.ts'
import { deg } from '../../src/motion/real/legs.ts'
import type { Quat } from '../../src/body/quat.ts'
import { sample, subject } from './check.ts'

const angle = (a: Quat, b: Quat) => 2 * Math.acos(Math.min(1, Math.abs(a.reduce((sum, c, j) => sum + c * b[j], 0)))) / deg
const difference = (a: Quat[], b: Quat[], names: string[]) => Math.max(...names.map(n => angle(a[bone(n)], b[bone(n)])))
const arm = (s: string) => ['clavicle_', 'upperarm_', 'lowerarm_', 'hand_'].map(n => n + s)

export function response(walking: boolean, tick: number, person = subject) {
  const m = measure(person)
  const actors = Array.from({ length: 5 }, () => new Mind(person, m, {}, here))
  for (const a of actors) {
    a.do('wave', { speed: walking ? 1.31 : undefined })
    for (let i = 0; i < tick; i++) a.tick()
  }
  const [, stopped, talking, pointing, other] = actors
  const job = stopped.do('stop', {})
  talking.do('talk', {})
  pointing.do('point', { to: [2.6, 1.6, 4 + pointing.at[2]] })
  other.do('wave', { side: 'left', speed: walking ? 1.31 : undefined })
  const seconds = { stop: Infinity, talk: Infinity, point: Infinity, wave: Infinity, stand: Infinity, done: Infinity }
  const arms = [...arm('l'), ...arm('r')]
  for (let i = 1; i <= 270; i++) {
    const [w, s, t, p, l] = actors.map(a => { a.tick(); return a.pose(1).pose.rotations })
    if (difference(w, s, arms) > 1) seconds.stop = Math.min(seconds.stop, i / 60)
    if (difference(t, s, arms) > 1) seconds.talk = Math.min(seconds.talk, i / 60)
    if (difference(p, s, arm('l')) > 1) seconds.point = Math.min(seconds.point, i / 60)
    if (difference(l, w, arm('l')) > 1) seconds.wave = Math.min(seconds.wave, i / 60)
    if (stopped.doing === 'stand' && stopped.speed < 0.05) seconds.stand = Math.min(seconds.stand, i / 60)
    if (job.status === 'done') seconds.done = Math.min(seconds.done, i / 60)
    if (Object.values(seconds).every(Number.isFinite)) break
  }
  return { seed: person.seed, walking, tick, seconds }
}

export function conversation() {
  return [sample[4], sample[13]].map((person, turn) => {
    const m = measure(person), speaker = new Mind(person, m, {}, here), still = new Mind(person, m, {}, here)
    const rows = []
    for (let i = 0; i < 1950; i++) {
      if (i === 30) speaker.do('talk', { turn })
      if (i === 1830) speaker.do('stop', {})
      speaker.tick()
      still.tick()
      const a = speaker.pose(1).pose.rotations, b = still.pose(1).pose.rotations
      const diff = (keys: string[]) => +difference(a, b, keys).toFixed(3)
      rows.push({ i, l: diff(arm('l')), r: diff(arm('r')), spine: diff(['spine_01']), head: diff(['neck_01','head']) })
    }
    return { seed: person.seed, rows }
  })
}

if (import.meta.main) {
  const times = [false, true].flatMap(w => [78, 320].map(t => response(w, t)))
  const speakers = conversation()
  for (const { walking, tick, seconds } of times) console.log(walking, tick, seconds)
  for (const [turn, { rows }] of speakers.entries()) {
    for (const t of (turn ? [14.07,19.07,20.57,21.57,26.57,27.57,28.23,29.07] : [2.37,2.87,3.37,15.73,16.57,17.4])) console.log(turn,t,rows[Math.round(t * 60)])
  }
  writeFileSync(process.argv[2] ?? 'out/pr/response.json', JSON.stringify({ times, speakers }))
}
