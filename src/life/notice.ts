/** What somebody knows, and when they come to know it. */
import { createChance, type Chance } from './chance.ts'

/** Something in view, in the frame the person moves in. `since`: seconds it has been moving, or still. */
export interface Seen { id: string; at: [number, number, number]; velocity: [number, number, number]; since: number }

export const isMoving = (s: Seen) => Math.hypot(...s.velocity) > 0.05

export class Notice {
  private readonly draw: Chance
  private readonly age: number
  private readonly attention: number
  private readonly states = new Map<string, { moving: boolean; since: number; due?: number }>()

  constructor(seed: number, id: string, age: number, attention: number) {
    this.draw = createChance(seed, `${id}/notice`)
    this.age = age
    this.attention = attention
  }

  /** The things that began to move and are noticed in this tick. `behind` tells what the head is turned away from. */
  step(dt: number, seen: Seen[], behind: (s: Seen) => boolean): Seen[] {
    return seen.filter((s) => {
      const moving = isMoving(s)
      const before = this.states.get(s.id)
      const state = { moving, since: s.since, due: before?.due }
      this.states.set(s.id, state)
      if (moving && (!before?.moving || s.since < before.since)) {
        const cares = !this.draw.chance(0.35 * (1 - this.attention))
        const tail = -Math.log(1 - this.draw.next()) * (this.attention < 0.5 ? 0.9 : 0.25)
        // the less somebody attends, the later the ball gets through to them
        state.due = cares ? 0.35 + 0.00055 * this.age + 1.2 * (1 - this.attention) + tail + (behind(s) ? 0.3 : 0) : undefined
      }
      if (state.due === undefined) return false
      state.due -= dt
      if (state.due > 0) return false
      state.due = undefined
      return true
    })
  }
}
