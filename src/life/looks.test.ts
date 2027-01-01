/** People who wait and look about, read from the finished poses: head and chest go round no faster than those of the people who were recorded, and no hand is held up in the air. */
import { expect, test } from 'vitest'
import { rotate } from '../body/quat.ts'
import { bone } from '../body/skeleton.ts'
import { here } from '../motion/analyse.ts'
import { cast } from './cast.ts'
import { deg } from './chance.ts'
import { Waiting } from './waiting.ts'
import WAITS from './waits.json' with { type: 'json' }

/** radians from which on an arm is bent, and held away from the body */
const BENT = 40 * deg, OUT = 15 * deg
/** steps of a recording in a fifth of a second, and ticks in it */
const STEPS = Math.round(0.2 / WAITS.every), TICKS = 12
const fastest = (angles: number[], over: number) => angles.reduce((most, v, i) => (i < over ? most : Math.max(most, Math.abs(v - angles[i - over]) * 5)), 0)
const recorded = (part: (curve: (key: string) => number[]) => number[]) => Math.max(...WAITS.pieces.map((p) => fastest(part((key) => p.curves[WAITS.keys.indexOf(key)]), STEPS)))
/** a head that nods as it turns looks a little further round than it turns on the neck */
const NODS = 1.1
/** degrees a second */
const CHEST = recorded((curve) => curve('twist')), HEAD = NODS * recorded((curve) => curve('twist').map((v, i) => v + curve('head yaw')[i]))

test.each([[0, 200], [1, 100], [2, 100], [3, 100]])('group %i: nobody whips round when a look begins or ends', (number, seconds) => {
  const waiting = new Waiting(cast(number), true, undefined, undefined, here)
  const ways = waiting.people.map(() => ({ head: [] as number[], chest: [] as number[], stands: [] as boolean[] }))
  waiting.pass(6)
  for (let i = 0; i < seconds * 60; i++) {
    waiting.step()
    waiting.people.forEach(({ frame }, k) => {
      const yaw = (name: string, before = 0) => { const [x, , z] = rotate(frame.world.rotation[bone(name)], [0, 0, 1]), v = (Math.atan2(x, z) * 180) / Math.PI; return v - 360 * Math.round((v - before) / 360) }, way = ways[k]
      way.head.push(yaw('head', way.head.at(-1)))
      way.chest.push(yaw('spine_03', way.chest.at(-1)))
      way.stands.push(frame.state === 'stand' && frame.contact.l && frame.contact.r)
    })
  }
  // whoever turns round on their feet has other limits
  const most = (of: 'head' | 'chest') => ways.map((way) => Math.max(...way[of].map((v, i) => (i >= TICKS && way.stands.slice(i - TICKS, i + 1).every(Boolean) ? Math.abs(v - way[of][i - TICKS]) * 5 : 0))))
  const head = most('head'), chest = most('chest')
  console.log(`group ${number}: head ${head.map((v) => v.toFixed(0)).join(' ')} of ${HEAD.toFixed(0)}, chest ${chest.map((v) => v.toFixed(0)).join(' ')} of ${CHEST.toFixed(0)} degrees a second`)
  expect(Math.max(...head)).toBeLessThan(HEAD)
  expect(Math.max(...chest)).toBeLessThan(CHEST)
}, 480_000)

test('nobody holds a bent arm out with nothing under the hand', () => {
  const waiting = new Waiting(cast(0), true, undefined, undefined, here), since = new Map<string, number>()
  const seconds = 194
  let bare = 0
  for (let i = 0; i < seconds * 60; i++) {
    waiting.step()
    for (const { id, life } of waiting.people) for (const s of ['l', 'r'] as const) {
      const { hold, upper } = life!['moment'], out = Object.values(hold[s]).every((v) => !v) && upper[s].elbow! > BENT && upper[s].abd! > OUT
      const from = out ? (since.get(id + s) ?? i) : undefined
      if (from === undefined) {
        // shorter than that an arm is on its way
        const began = since.get(id + s)
        if (began !== undefined && i - began > 120) bare += i - began
        since.delete(id + s)
      } else since.set(id + s, from)
    }
  }
  for (const began of since.values()) bare += seconds * 60 - began
  const share = bare / (seconds * 60 * 6)
  console.log(`bent with nothing under the hand for ${(share * 100).toFixed(1)} % of the time`)
  expect(share).toBeLessThan(0.05)
}, 240_000)
