/** Several people waiting round a ball, on one clock of sixtieths of a second. */
import { bone } from '../body/skeleton.ts'
import { shared } from '../motion/files.ts'
import type { Frame } from '../motion/mover.ts'
import { move, type Moving, type Shared } from '../motion/moves.ts'
import { createRig, type Rig } from '../motion/solver.ts'
import { measure } from '../person/measure.ts'
import { Ball, RADIUS } from './ball.ts'
import type { Member } from './cast.ts'
import type { Ball as Round } from './shape.ts'
import { TICK } from './tick.ts'
import { ROUND, type Fit } from './touch.ts'
import { Life, type Seen } from './life.ts'

/** metres from a hand within which other people matter to it */
const CLOSE = 0.35
/** seconds in which arms find their place on the body, wherever the recording had them */
const FOUND = 1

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

  /** `fits`: the skin of each of them and their arms in every hold, so that hands lie on the body and never in it */
  constructor(members: Member[], alive: boolean, clock?: () => number, fits?: Fit[], from: Shared = shared()) {
    this.clock = clock
    const lives: Life[] = []
    this.people = members.map((m, i) => {
      const measures = measure(m.person)
      const rig = createRig(measures)
      const mover = move(rig, m.person, from)
      const life = alive ? new Life(m.person, measures, { id: m.id, attention: m.attention, fit: fits?.[i], beside: lives }) : undefined
      if (life) lives.push(life)
      return { ...m, rig, mover, life, frame: mover.current, before: mover.current }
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

  /** What other people have close to somebody's hands, in the frame that person moves in. */
  private near(p: Someone): Round[] {
    const hands = (['hand_l', 'hand_r'] as const).map((n) => p.frame.world.position[bone(n)])
    return this.people.flatMap((other) => (other === p ? [] : ROUND.flatMap(([name, radius]) => {
      const [x, y, z] = other.frame.world.position[bone(name)], [ax, az] = this.inside(p, ...this.outside(other, x, z))
      return hands.some((h) => Math.hypot(h[0] - ax, h[1] - y, h[2] - az) < CLOSE + radius) ? [{ at: [ax, y, az] as [number, number, number], radius }] : []
    })))
  }

  /** Some seconds go by that nobody sees. Hands on bodies are most of the work of a tick, and only the last of these seconds have them. */
  pass(seconds: number) {
    const until = this.time + seconds - TICK / 2
    while (this.time < until) {
      for (const { life } of this.people) if (life) life.unseen = this.time < until - FOUND
      this.step()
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
    const asks = this.people.map((p, i) => {
      if (!p.life) return undefined
      const [x, z] = this.inside(p, ...ball.at), [vx, vz] = this.inside(p, p.spot.x + ball.velocity[0], p.spot.z + ball.velocity[1])
      const seen: Seen[] = [{ id: 'ball', at: [x, RADIUS, z], velocity: [vx, 0, vz], since: ball.since }]
      for (const h of heads) {
        if (h.id === p.id) continue
        const [hx, hz] = this.inside(p, h.x, h.z)
        seen.push({ id: h.id, at: [hx, h.y, hz], velocity: [0, 0, 0], since: this.time })
      }
      const beside = this.people.flatMap(({ life }, k) => (life && k !== i ? [life] : []))
      // of two who are about to move an arm, the first goes
      const claimed = this.people.slice(0, i).some(({ life }) => life?.soon)
      return p.life.step(TICK, p.frame, seen, claimed || beside.some((l) => l.stirred), beside.map((l) => l.rest), beside.some((l) => l.stepping))
    })
    const middle = clock?.() ?? 0, near = this.people.map((p) => this.near(p))
    this.people.forEach((p, i) => {
      p.before = p.frame
      const frame = p.mover.advance(TICK, asks[i])
      p.frame = p.life?.finish(TICK, p.rig, frame, near[i]) ?? frame
    })
    if (clock) {
      this.cost.life += (middle - start - this.cost.life) * 0.05
      this.cost.move += (clock() - middle - this.cost.move) * 0.05
    }
  }
}
