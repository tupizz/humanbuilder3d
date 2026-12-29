/**
 * Two hundred people do the two things in which a crowd showed a bone that jumps: they get up from a crouch, and they stop from a run.
 * What a bone may turn in one sixtieth of a second is read from the recordings the movement comes from, not from the engine.
 * What could go wrong: a hand that leaves its thigh finds no way to lie on it any more and turns over; the front of a thigh is lost as it
 * comes upright; a hip is turned for the heading of a foot on its toes, which says nothing; a leg in the air is asked for more than its
 * length, locks and springs open; the same leg lands locked and gives way in one tick.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { inverse, mul, type Quat } from '../../body/quat.ts'
import { bone, PARENTS } from '../../body/skeleton.ts'
import { measure } from '../../person/measure.ts'
import { createPerson, type Person } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import { moves } from '../analyse.ts'
import { FASTEST } from '../rules.ts'
import { createRig } from '../solver.ts'
import { Piece, type Library } from './piece.ts'

const TICK = 1 / 60, CROWD = 200, deg = Math.PI / 180
/** the largest turn in a tick, and the largest turn straight back from one tick to the next, degrees */
interface Jolt { turn: number; back: number }
const none = (): Jolt => ({ turn: 0, back: 0 })
const LEGS = ['thigh_l', 'thigh_r', 'calf_l', 'calf_r'] as const, ARMS = ['upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r'] as const

/** Hip, knee and elbow of everybody who was recorded doing `kind`: two bones as long as each other between hip and ankle, at the pace of an adult's leg. */
function recorded(file: 'steps' | 'acts', kinds: string[]): Record<'thigh' | 'calf' | 'elbow', Jolt> {
  const { names, pieces } = JSON.parse(readFileSync(new URL(`data/${file}.json`, import.meta.url), 'utf8')) as Library, out = { thigh: none(), calf: none(), elbow: none() }
  for (const r of pieces.filter((p) => kinds.includes(p.kind))) {
    const p = new Piece(names, r, 0.87, false, 1)
    for (const s of ['L', 'R']) {
      const now = (t: number) => {
        const c = s === 'L' ? 0.1 : -0.1, turn = p.at('turn', t), hip = [p.at('x', t) + c * Math.cos(turn), p.at('height', t), p.at('z', t) - c * Math.sin(turn)], [x, y, z] = ['X', 'Y', 'Z'].map((k, i) => p.at(`foot${k}${s}`, t) - hip[i])
        const calf = 2 * Math.acos(Math.min(1, Math.hypot(x, y, z)))
        return { calf, thigh: Math.atan2(z, -y) + calf / 2 + p.at('tilt', t), elbow: p.at(`elbow${s}`, t) }
      }
      for (const n of ['thigh', 'calf', 'elbow'] as const) for (let t = 0, was = 0; t + TICK < p.seconds; t += TICK) {
        const by = (now(t + TICK)[n] - now(t)[n]) / deg
        out[n].turn = Math.max(out[n].turn, Math.abs(by))
        if (by * was < 0) out[n].back = Math.max(out[n].back, Math.min(Math.abs(by), Math.abs(was)))
        was = by
      }
    }
  }
  return out
}

/** Somebody who is told things at given ticks: every bone against its parent, tick by tick. */
class Watched {
  readonly mover
  private readonly turns: Quat[][] = []
  constructor(person: Person) {
    this.mover = moves(createRig(measure(person)), person)
  }
  get now() {
    return this.turns.length
  }
  go(ticks: number) {
    for (let i = 0; i < ticks; i++) {
      this.mover.advance(TICK)
      const { rotation } = this.mover.current.world
      this.turns.push(rotation.map((q, k) => (PARENTS[k] < 0 ? q : mul(inverse(rotation[PARENTS[k]]), q))))
    }
  }
  jolt(name: string, from: number, to = this.now): Jolt {
    const k = bone(name), out = none()
    let was: Vec3 = [0, 0, 0]
    for (let i = from; i < to; i++) {
      const [x, y, z, w] = mul(inverse(this.turns[i - 1][k]), this.turns[i][k]), s = ((w < 0 ? -2 : 2) / deg), by: Vec3 = [x * s, y * s, z * s], long = Math.hypot(...was)
      out.turn = Math.max(out.turn, Math.hypot(...by))
      if (long > 0) out.back = Math.max(out.back, Math.min(long, -(by[0] * was[0] + by[1] * was[1] + by[2] * was[2]) / long))
      was = by
    }
    return out
  }
}

describe('two hundred people', () => {
  test('get up from a crouch without a bone that jumps', () => {
    const { thigh, calf } = recorded('acts', ['crouch']), elbow = Math.max(recorded('acts', ['lift', 'pick']).elbow.turn, recorded('steps', ['halt']).elbow.turn), wrong: string[] = []
    for (let n = 0; n < CROWD; n++) {
      const w = new Watched(createPerson(n))
      w.go(20)
      w.mover.command({ action: 'crouch' })
      w.go(150 + (n % 7) * 9)
      const told = w.now
      w.mover.command({ action: 'stop' })
      w.go(80)
      const see = (name: string, turn: number, back: number) => { const j = w.jolt(name, told); if (j.turn > turn || j.back > back) wrong.push(`${n} ${name} turns ${j.turn.toFixed(1)}, back ${j.back.toFixed(1)}`) }
      // many of them go lower than those in the hall did, in the same time
      for (const b of LEGS) { const r = b.startsWith('thigh') ? thigh : calf; see(b, r.turn * 1.4, 1) }
      // nobody was recorded with their hands on their thighs: the fastest elbow of all the recordings, and half as much again
      for (const b of ARMS) see(b, elbow * 1.5, 4.5)
    }
    expect(wrong).toEqual([])
  }, 900_000)

  test('stop from a run without a leg that locks and springs open', () => {
    const halt = recorded('steps', ['halt']), wrong: string[] = []
    // the stride they are in goes on to its end, so the speed of a run is right as well; the table says what 95 of 100 strides keep to
    const most = { thigh: 1.1 * Math.max(halt.thigh.turn, FASTEST.run.hip * TICK), calf: 1.1 * Math.max(halt.calf.turn, FASTEST.run.knee * TICK) }
    for (let n = 0; n < CROWD; n++) {
      const w = new Watched(createPerson(n))
      // every second one goes over from a fast walk; those of the others who are told first are still on their way into the run
      if (n % 2) (w.mover.command({ action: 'walk', speed: 1.7 }), w.go(110))
      w.mover.command({ action: 'run' })
      // a stride is about 42 ticks: a stop on either foot
      w.go(150 + (n % 4) * 11)
      const told = w.now
      w.mover.command({ action: 'stop' })
      w.go(75)
      for (const b of LEGS) {
        const part = b.startsWith('thigh') ? 'thigh' : 'calf', j = w.jolt(b, told)
        if (j.turn > most[part] || j.back > halt[part].back) wrong.push(`${n} ${b} turns ${j.turn.toFixed(1)}, back ${j.back.toFixed(1)}`)
      }
    }
    expect(wrong).toEqual([])
  }, 900_000)
})
