/** What either side does on our body, written like a recording, so that rules.py measures both with one ruler.
 *  The marker both laboratories call toe sits on the ball of the foot, so the ball it is here.
 *  `stand` waits without an order, `halt` has walked and stopped 5 seconds before.
 *  node dump.ts <walk|run|stand|halt> <engine|learned> [speed [number of the person]]  ->  out/base-movimento/dump/<action>-<kind>[-speed].json */
import { mkdirSync, writeFileSync } from 'node:fs'
import { rotate } from '../../src/body/quat.ts'
import { bone } from '../../src/body/skeleton.ts'
import { sole } from '../../src/motion/feet.ts'
import type { PersonPatch } from '../../src/person/person.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { someone } from './body.ts'
import { performer } from './film.ts'

const PEOPLE: PersonPatch[] = [
  { sex: 1, age: 30, fat: 0.2, height: 1.78 }, { sex: 0, age: 30, fat: 0.27, height: 1.65 }, { sex: 0, age: 45, fat: 0.33, height: 1.65 }, { sex: 1, age: 75, fat: 0.28, height: 1.7 }, { sex: 0, age: 75, fat: 0.33, height: 1.6 },
]
const [action = 'walk', kind = 'learned', speed, only] = process.argv.slice(2), RATE = 60
const round = (v: number) => Math.round(v * 1e5) / 1e5
const out = PEOPLE.flatMap((patch, i) => {
  if (only && i !== +only) return []
  const s = someone(patch), m = performer(kind as 'learned', s, i + 1)
  if (action !== 'stand') m.command({ action: action === 'halt' ? 'walk' : (action as 'walk'), ...(speed ? { speed: +speed } : {}) })
  const rec: Record<string, any> = { who: `${kind}${i}`, age: patch.age, rate: RATE, strikes: [[], []], offs: [[], []] }
  const two = ['hip', 'knee', 'ankle', 'heel', 'toe', 'shoulder', 'elbow', 'wrist', 'hand']
  for (const k of two) rec[k] = [[], []]
  for (const k of ['pelvis', 'head', 'R_pelvis', 'R_chest', 'R_head']) rec[k] = []
  let before = { l: true, r: true }
  for (let n = 0; n < RATE * 11; n++) {
    if (action === 'halt' && n === RATE * 3) m.command({ action: 'stop' })
    const f = m.advance(1 / RATE), t = n / RATE - (action === 'halt' ? 8 : 3)
    if (t < 0) { before = { ...f.contact }; continue }
    const at = (b: string) => f.world.position[bone(b)].map(round)
    ;(['l', 'r'] as const).forEach((s, k) => {
      const p = sole((m as any).rig ?? (m as any).gait.rig, f.world, s)
      const by: Record<string, number[]> = { hip: at(`thigh_${s}`), knee: at(`calf_${s}`), ankle: at(`foot_${s}`), heel: p.heel.map(round), toe: p.ball.map(round), shoulder: at(`upperarm_${s}`), elbow: at(`lowerarm_${s}`), wrist: at(`hand_${s}`), hand: at(`middle_01_${s}`) }
      for (const name of two) rec[name][k].push(by[name])
      if (f.contact[s] !== before[s]) rec[f.contact[s] ? 'strikes' : 'offs'][k].push(t)
    })
    before = { ...f.contact }
    rec.pelvis.push([0, 1, 2].map((c) => round((f.world.position[bone('thigh_l')][c] + f.world.position[bone('thigh_r')][c]) / 2)))
    rec.head.push(at('head'))
    for (const [name, b] of [['R_pelvis', 'pelvis'], ['R_chest', 'spine_03'], ['R_head', 'head']] as const) {
      const q = f.world.rotation[bone(b)], x = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((v) => rotate(q, v as Vec3))
      rec[name].push([0, 1, 2].map((r) => x.map((c) => round(c[r]))))
    }
  }
  return [rec]
})
const at = new URL('../../out/base-movimento/dump/', import.meta.url).pathname
mkdirSync(at, { recursive: true })
writeFileSync(`${at}${action}-${kind}${speed ? `-${speed}` : ''}.json`, JSON.stringify(out))
