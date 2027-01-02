import type { MoveName } from '../character/lists.ts'
import type { CharacterMove } from '../character/character.ts'
import { traits } from '../motion/traits.ts'
import type { Person } from '../person/person.ts'
import { targets } from '../person/targets.ts'

/** Full-length portraits, in multiples of stature: where the middle is from where somebody stands, and the least that is seen. */
const standing = { x: 0, y: 0.535, z: 0, tall: 1.24, wide: 0.62 }
type Frame = typeof standing
type Reach = (move: { name: string; speed?: number; width?: number }, person: Person) => Frame

const upTo = (value: number, from: number, to: number) => Math.max(0, Math.min(1, (value - from) / (to - from)))
/** A picture that leaves 18 pixels beside a body this wide on each side of a narrow window. */
const around = (wide: number): Frame => ({ ...standing, wide: 1.1 * wide })
const legs = ({ proportions: { legs, feet } }: Person) => 0.01 * (legs + feet)
const arms = ({ fat, proportions: { arms, hands, shoulders } }: Person) => 0.016 * arms + 0.01 * hands + 0.006 * shoulders + 0.1 * fat
/**
 * How wide each move is over a turn through 360 degrees. Measured on the skin of people of 1.40 to 2.08 m, from the lightest to the heaviest and with the shortest and the longest limbs;
 * reach.test.ts holds the numbers to the bodies, from both sides.
 */
const REACH: Record<MoveName, Reach> = {
  walk: (_, person) => around(0.7 + 1.2 * legs(person)),
  run: ({ speed = 3 }, person) => {
    // Strides open with how many times their own height somebody covers in a second.
    const pace = speed / person.height
    return around(0.67 + legs(person) + 0.32 * upTo(pace, 1.6, 3) + 0.05 * upTo(pace, 3, 5))
  },
  // Halfway to the middle of a right-hand wave. The hand needs room at the top too.
  wave: ({ width = 1 }, person) => ({ ...around(0.6 + 0.2 * width + arms(person)), x: -0.06, y: 0.583, z: 0.07, tall: 1.295 }),
  talk: (_, person) => around(0.8 + arms(person)),
  // With the room that long arms need on the way up.
  crouch: (_, { proportions: { arms, hands, shoulders } }) => ({ ...standing, wide: 0.62 + 0.04 * Math.max(0, arms, hands, shoulders) }),
}

/** Seconds to open, before a hand that already rises gets there, and to close, which nothing waits for. Then how far one sixtieth of a second may zoom, and move the subject as a share of the height of the picture. */
const OPENS = 0.3, CLOSES = 0.75, TICK = 1 / 60, ZOOM = 0.044, TRAVEL = 0.0043
const pixels = (f: Frame, width: number, height: number) => Math.min(height / f.tall, width / f.wide)
const distance = (a: Frame, b: Frame, before: number, after: number) =>
  Math.hypot(a.x * before - b.x * after, (a.y - standing.y) * before - (b.y - standing.y) * after, a.z * before - b.z * after)
const reach = (move: CharacterMove | undefined, person: Person) => move ? REACH[move.name](move, person) : standing
const blend = (a: Frame, b: Frame, t: number): Frame => {
  const mix = (v: number, w: number) => v + (w - v) * t
  return { x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z), wide: mix(a.wide, b.wide), tall: mix(a.tall, b.tall) }
}

/** The same picture, with both sizes as large as this window shows them. */
const shownIn = (f: Frame, width: number, height: number): Frame => {
  const scale = pixels(f, width, height)
  return { ...f, wide: width / scale, tall: height / scale }
}
/**
 * On the way from one picture to another. It blends what the window shows, which stops gently even where the axis that decides changes on the way.
 * Neither size passes the larger of the two: a window that takes another shape in the middle finds nobody smaller than in the wider picture.
 */
const between = (a: Frame, b: Frame, t: number, width: number, height: number): Frame => {
  const even = blend(shownIn(a, width, height), shownIn(b, width, height), t)
  return { ...even, wide: Math.min(even.wide, Math.max(a.wide, b.wide)), tall: Math.min(even.tall, Math.max(a.tall, b.tall)) }
}

// A wave reaches off center. The smallest circle containing both reaches may need more than the larger diameter.
function together(a: Frame, b: Frame): Frame {
  const gap = Math.hypot(b.x - a.x, b.z - a.z)
  const wide = Math.max(a.wide, b.wide, gap + (a.wide + b.wide) / 2)
  const { x, z } = gap ? blend(a, b, (wide - a.wide) / (2 * gap)) : a
  return { x, z, wide, y: Math.max(a.y, b.y), tall: Math.max(a.tall, b.tall) }
}

const equal = (a: Frame, b: Frame) => a.x === b.x && a.y === b.y && a.z === b.z && a.wide === b.wide && a.tall === b.tall

/**
 * The speed at which a move no longer needs the room of the one before it. Up to 2.5 m/s every run has the same picture, and the slowest sways above the speed it was asked for.
 * Whoever is not told how fast to run does it at their own pace, which is above 3 m/s for the tall and the strong.
 */
const settles = (move: CharacterMove | undefined, person: Person) =>
  0.15 + (move?.name === 'run' ? Math.max(2.5, move.speed ?? traits(person, targets(person)).running) : 2.5)

/** Keep the current picture as the starting point even if a slider or another tap interrupts a move. */
export function framing(move: CharacterMove | undefined, person: Person) {
  let current = reach(move, person), start = current, end = current, elapsed = 0
  let outgoing: Frame | undefined, remaining = 0, calm = 0
  function aim(next: Frame) {
    if (equal(end, next)) return
    start = current
    end = next
    elapsed = 0
  }
  function plan() {
    const wanted = reach(move, person)
    calm = settles(move, person)
    aim(outgoing ? together(outgoing, wanted) : wanted)
  }
  function advance(seconds: number, speed: number, width: number, height: number, reduced: boolean) {
    if (outgoing && (remaining -= seconds) <= 0) {
      if (speed <= calm) {
        outgoing = undefined
        aim(reach(move, person))
      }
    }
    if (current === end || !width || !height) return
    const closes = pixels(end, width, height) > pixels(start, width, height)
    const t = Math.min(1, (elapsed += seconds) / (closes ? CLOSES : OPENS))
    const next = t === 1 ? end : between(start, end, t * t * (3 - 2 * t), width, height)
    // Bound both the speed of the zoom and the travel of the subject on a tall screen.
    const before = pixels(current, width, height), share = seconds / TICK, travel = TRAVEL * Math.max(1000, height)
    const fits = (f: Frame) => {
      const after = pixels(f, width, height)
      return Math.abs(after / before - 1) <= ZOOM * share && distance(current, f, before, after) <= travel * share
    }
    if (reduced) current = end
    else if (fits(next)) current = next
    else {
      // A change of the limiting axis makes the projected size nonlinear even within one step.
      let low = 0, high = 1
      for (let i = 0; i < 12; i++) {
        const mid = (low + high) / 2
        if (fits(between(current, next, mid, width, height))) low = mid
        else high = mid
      }
      current = between(current, next, low, width, height)
    }
  }
  return {
    get frame() { return current },
    get moving() { return current !== end },
    change(previous: CharacterMove | undefined, next: CharacterMove | undefined, who: Person) {
      if (previous) {
        const old = reach(previous, who)
        outgoing = outgoing ? together(outgoing, old) : old
        // An arm takes 0.7 s to lower. Hands can stay out for balance for 3 s after a brisk walk
        // and 3.4 s after a sprint, even though the feet have already stopped.
        const hold = previous.name === 'run' ? 3.6 : previous.name === 'walk' ? 3.15 : previous.name === 'crouch' ? 1 : 0.75
        remaining = Math.max(remaining, hold)
      }
      move = next
      person = who
      plan()
    },
    resize(who: Person) {
      person = who
      plan()
    },
    /** Slow pictures take the same path as sixty in a second, so the camera meets a rising hand at the same moment on every device. */
    step(seconds: number, speed: number, width: number, height: number, reduced: boolean) {
      const before = current
      for (let left = seconds; left > 1e-9; left -= TICK) advance(Math.min(TICK, left), speed, width, height, reduced)
      return current !== before
    },
  }
}
