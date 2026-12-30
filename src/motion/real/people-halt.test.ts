/** Whoever runs and is told to stop, or to walk: how far the hips sink, how the speed goes, and what the arms do. */
import { describe, expect, test } from 'vitest'
import { bone } from '../../body/skeleton.ts'
import type { PersonPatch } from '../../person/person.ts'
import { known, legAngles } from '../analyse.ts'
import { centreOfMass } from '../solver.ts'
import { drawOf } from './gait.ts'
import { People } from './people.ts'
import { body, FPS, RUNNERS } from './testing.ts'

/** Somebody who runs from the first tick, is told to stop after `at` seconds, and has four seconds for it: where hips and mass are, and how far the forearms are up, degrees. Three questions are asked of each film, and it is made once. */
interface Halt { leg: number; /** the hips, up and ahead */ high: number[]; ahead: number[]; /** the mass, ahead */ mass: number[]; arm: Record<'l' | 'r', number[]> }
const halts = new Map<string, Halt>()
function halted(patch: PersonPatch, seed: number, at: number): Halt {
  const key = JSON.stringify([patch, seed, at]), had = halts.get(key)
  if (had) return had
  const { person, rig } = body(patch, seed), m = new People(rig, person, known, drawOf(seed)), J = rig.measures.joints, out: Halt = { leg: J.hip[1] - J.ankle[1], high: [], ahead: [], mass: [], arm: { l: [], r: [] } }
  m.command({ action: 'run' })
  for (let i = 0; i < (at + 4) * FPS; i++) {
    if (i === Math.round(at * FPS)) m.command({ action: 'stop' })
    const { angles, world } = m.advance(1 / FPS), [, y, z] = world.position[bone('pelvis')]
    out.high.push(y)
    out.ahead.push(z)
    out.mass.push(centreOfMass(rig, world)[2])
    for (const s of ['l', 'r'] as const) out.arm[s].push(((angles[s]!.arm!.flex! + angles[s]!.arm!.elbow!) * 180) / Math.PI)
  }
  halts.set(key, out)
  return out
}

describe('a stop', () => {
  // one saw a flight without the push that began it: the body fell by 11 % of the leg and landed squatting
  test.each(RUNNERS.flatMap(([name, patch, seed]) => [6, 6.2, 6.4, 6.6].map((at) => [name, at, patch, seed] as const)))('%s, told at %d s: from a run the hips sink no lower than those of the people recorded', (_, at, patch, seed) => {
    const { high, leg } = halted(patch, seed, at)
    const sinks = (h: readonly number[]) => (h.at(-1)! - Math.min(...h)) / 1000, recorded = Math.max(...known.lib.pieces.filter((p) => p.kind === 'halt').map((p) => sinks(p.rows[known.lib.names.indexOf('height')])))
    expect(recorded).toBeCloseTo(0.11, 2)
    expect((high.at(-1)! - Math.min(...high.slice(at * FPS))) / leg).toBeLessThan(recorded + 0.005)
  })
})

// all of the speed went in one step: the foot came down so far ahead that the body fell onto it, 10 to 21 % of the leg below where it walks
test.each(RUNNERS)('%s: who slows from a run to a walk goes down no further than the person recorded, and bends the knee no more', (_, patch, seed) => {
  const { person, rig } = body(patch, seed), J = rig.measures.joints, leg = J.hip[1] - J.ankle[1]
  for (const speed of [2.4, undefined]) for (const at of [6, 6.2]) {
    const m = new People(rig, person, known, drawOf(seed)), high: number[] = [], knee: number[] = [], went: number[] = []
    m.command({ action: 'run', speed })
    for (let i = 0; i < (at + 5) * FPS; i++) {
      if (i === Math.round(at * FPS)) m.command({ action: 'walk' })
      const f = m.advance(1 / FPS), p = f.world.position, low = p[bone('foot_l')][1] < p[bone('foot_r')][1] ? 'l' : 'r'
      high.push(p[bone('pelvis')][1])
      knee.push(legAngles(f, low).knee)
      went.push(f.speed)
    }
    const from = at * FPS, walks = high.slice(-2 * FPS).sort((a, b) => a - b)[FPS], turn = high.slice(from, from + 3 * FPS), lowest = turn.indexOf(Math.min(...turn))
    // five times out of a run of 2.4 to 2.7 m/s: 6 to 12 % of the leg below their own walk, with the knee they stood on at 38 to 60 degrees
    expect((walks - turn[lowest]) / leg).toBeLessThan(0.122)
    expect(knee[from + lowest]).toBeLessThan(60)
    expect(went[from + 3 * FPS]).toBeLessThan(1.7)
  }
})

// the body was drawn back to where the recorded one was over its foot: from 2.4 to 1.0 m/s in 0.15 s, and up to 1.5 again
test.each(RUNNERS)('%s: who stops from a run slows down and does not speed up again on the way', (_, patch, seed) => {
  for (const at of [6, 6.2, 6.4, 6.6]) {
    const z = halted(patch, seed, at).mass.slice(0, Math.ceil((at + 3) * FPS))
    // over a tenth of a second, as the eye sees it
    const speed = z.slice(6).map((v, i) => ((v - z[i]) * FPS) / 6).slice(at * FPS)
    let low = Infinity, again = 0
    for (const v of speed) (low = Math.min(low, v)), (again = Math.max(again, v - low))
    // a runner brakes as a foot lands and pushes off again: in the steady run that is 0.2 to 0.3 m/s
    expect(again).toBeLessThan(0.35)
  }
})

// ours let go of the recorded swing at half of the speed: the forearm that was coming up sank before it got there
describe('the arms of a runner who stops', () => {
  const half = (z: readonly number[], w: number, from: number) => { const v = z.map((_, i) => z[Math.min(z.length - 1, i + w)] - z[Math.max(0, i - w)]), top = Math.max(...v.slice(from + w, from + 3 * w)); return v.findLastIndex((x) => x > top / 2) }
  /** how far a forearm still comes up from where it was */
  const rise = (v: readonly number[]) => { let low = Infinity, most = 0; for (const x of v) (low = Math.min(low, x)), (most = Math.max(most, x - low)); return most }
  /** once half of the speed is gone, degrees, the one that comes up further */
  const recorded = known.lib.pieces.filter((p) => p.kind === 'halt').map((p) => {
    const row = (n: string) => p.rows[known.lib.names.indexOf(n)], from = half(row('z'), 3, 0)
    return Math.max(...(['L', 'R'] as const).map((s) => rise(row(`armFlex${s}`).map((v, i) => ((v + row(`elbow${s}`)[i]) / 1000) * (180 / Math.PI)).slice(from))))
  })
  const film = (patch: PersonPatch, seed: number, at: number) => {
    const { ahead, arm } = halted(patch, seed, at), from = Math.round(at * FPS), now = from + half(ahead.slice(from), 6, 0)
    return { arm, now, up: Math.max(rise(arm.l.slice(now)), rise(arm.r.slice(now))) }
  }
  test.each(RUNNERS)('%s: finish the swing they are in, and only then hang', (_, patch, seed) => {
    for (const at of [6, 6.2, 6.4, 6.6]) {
      const { arm, now, up } = film(patch, seed, at)
      expect(up).toBeGreaterThan(Math.min(...recorded) - 5)
      // and no arm goes on swinging over feet that stand
      for (const s of ['l', 'r'] as const) for (const v of arm[s].slice(now + 1.6 * FPS)) expect(Math.abs(v - arm[s].at(-1)!)).toBeLessThan(5)
    }
  })
})
