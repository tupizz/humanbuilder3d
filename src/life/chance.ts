/** Waits with a long tail, one stream of draws for each part of each person. */
import { createRng, type Rng } from '../person/rng.ts'

export type Chance = Rng & {
  /** a wait: most are short, a few very long, never over three and a half means */
  long(mean: number): number
  chance(p: number): boolean
}

export function createChance(seed: number, stream: string): Chance {
  // inside, seed and first letter meet in one xor, so neighbours in both would share every draw: the seed is spelt out instead
  const rng = createRng(0, `${seed}/${stream}`)
  return {
    ...rng,
    long: (mean) => Math.min(3.5 * mean, mean * Math.exp(0.6 * rng.normal() - 0.18)),
    chance: (p) => rng.next() < p,
  }
}

export const deg = Math.PI / 180
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
/** speed and acceleration are zero at both ends */
export const ease = (t: number) => {
  const x = Math.min(1, Math.max(0, t))
  return x * x * x * (x * (x * 6 - 15) + 10)
}

/** A value that starts and arrives softly, in about `seconds`; mostly a share between 0 and 1. */
export class Soft {
  value: number
  private speed = 0
  private readonly pace: number
  constructor(value: number, seconds = 1) {
    this.value = value
    this.pace = 6 / seconds
  }
  /** `seconds`: how long it takes now, if not as long as ever. */
  step(to: number, dt: number, seconds?: number): number {
    const w = seconds ? 6 / seconds : this.pace, gap = this.value - to, pull = this.speed + w * gap, fade = Math.exp(-w * dt)
    this.speed = (this.speed - w * pull * dt) * fade
    return (this.value = to + (gap + pull * dt) * fade)
  }
}
