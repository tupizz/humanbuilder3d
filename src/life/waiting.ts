/** Several people waiting round a ball, on one clock of sixtieths of a second. */
import { bone } from '../body/skeleton.ts'
import { shared } from '../motion/files.ts'
import type { Frame } from '../motion/mover.ts'
import { move, type Moving, type Shared } from '../motion/moves.ts'
import { createRig, type Rig } from '../motion/solver.ts'
import { measure } from '../person/measure.ts'
import { Ball, RADIUS } from './ball.ts'
import type { Member } from './cast.ts'
import { Life, type Seen } from './life.ts'

export const TICK = 1 / 60

export interface Someone extends Member {
  rig: Rig
  mover: Moving
  /** absent for somebody the engine moves alone */
  life?: Life
  /** the pose of this tick and of the one before */
  frame: Frame
  before: Frame
}

export class Waiting {
  readonly people: Someone[]
  readonly ball = new Ball([0.42, 0.95])
  time = 0
  /** milliseconds of the last tick, when somebody gives a clock */
  readonly cost = { life: 0, move: 0 }
  private readonly clock?: () => number

  constructor(members: Member[], alive: boolean, clock?: () => number, from: Shared = shared()) {
    this.clock = clock
    this.people = members.map((m) => {
      const measures = measure(m.person)
      const rig = createRig(measures)
      const mover = move(rig, m.person, from)
      return { ...m, rig, mover, life: alive ? new Life(m.person, measures, { id: m.id, attention: m.attention }) : undefined, frame: mover.current, before: mover.current }
    })
    // people side by side do not set off with the same foot
    this.people.forEach(({ life }, k) => {
      const beside = this.people[k - 1]?.life
      if (life && beside) life.manner.turn.first = beside.manner.turn.first === 'near' ? 'far' : 'near'
    })
  }

  /** From the world into the frame one person moves in. */
  private inside(p: Someone, x: number, z: number): [number, number] {
    const sin = Math.sin(p.spot.turn), cos = Math.cos(p.spot.turn)
    const dx = x - p.spot.x, dz = z - p.spot.z
    return [dx * cos - dz * sin, dx * sin + dz * cos]
  }

  private outside(p: Someone, x: number, z: number): [number, number] {
    const sin = Math.sin(p.spot.turn), cos = Math.cos(p.spot.turn)
    return [p.spot.x + x * cos + z * sin, p.spot.z - x * sin + z * cos]
  }

  /** The middle of somebody's feet in the world. */
  feet(p: Someone): [number, number] {
    const { l, r } = p.frame.step
    return this.outside(p, (l.x + r.x) / 2, (l.z + r.z) / 2)
  }

  /** The ball goes to a place on the floor. */
  roll(x: number, z: number) {
    this.ball.roll([x, z], this.people.map((p) => this.feet(p)))
    for (const p of this.people) {
      if (p.life) continue
      const [dx, dz] = this.inside(p, x, z)
      p.mover.command({ action: 'turn', heading: Math.atan2(dx, dz) })?.catch(console.error)
    }
  }

  step() {
    const { ball, clock } = this
    this.time += TICK
    ball.step(TICK)
    const start = clock?.() ?? 0
    const heads = this.people.map((p) => {
      const h = p.frame.world.position[bone('head')]
      const [x, z] = this.outside(p, h[0], h[2])
      return { id: p.id, x, y: h[1] + 0.06, z }
    })
    // everybody answers to the tick before, so their order never matters
    const asks = this.people.map((p) => {
      if (!p.life) return undefined
      const [x, z] = this.inside(p, ...ball.at), [vx, vz] = this.inside(p, p.spot.x + ball.velocity[0], p.spot.z + ball.velocity[1])
      const seen: Seen[] = [{ id: 'ball', at: [x, RADIUS, z], velocity: [vx, 0, vz], since: ball.since }]
      for (const h of heads) {
        if (h.id === p.id) continue
        const [hx, hz] = this.inside(p, h.x, h.z)
        seen.push({ id: h.id, at: [hx, h.y, hz], velocity: [0, 0, 0], since: this.time })
      }
      return p.life.step(TICK, p.frame, seen)
    })
    const middle = clock?.() ?? 0
    this.people.forEach((p, i) => {
      p.before = p.frame
      p.frame = p.mover.advance(TICK, asks[i])
    })
    if (clock) {
      this.cost.life += (middle - start - this.cost.life) * 0.05
      this.cost.move += (clock() - middle - this.cost.move) * 0.05
    }
  }
}
