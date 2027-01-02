import { MOVES, standing } from '../character/lists.ts'
import type { CharacterMove } from '../character/character.ts'
import type { Person } from '../person/person.ts'

type Frame = typeof standing
/** Seconds of a change, and how far one sixtieth of a second may zoom, and move the subject as a share of the height of the picture. */
const DURATION = 0.3, TICK = 1 / 60, ZOOM = 0.044, TRAVEL = 0.0043
const pixels = (f: Frame, width: number, height: number) => Math.min(height / f.tall, width / f.wide)
const distance = (a: Frame, b: Frame, before: number, after: number) =>
  Math.hypot(a.x * before - b.x * after, (a.y - standing.y) * before - (b.y - standing.y) * after, a.z * before - b.z * after)
const reach = (move: CharacterMove | undefined, person: Person) => move ? MOVES[move.name].reach(move, person) : standing
const blend = (a: Frame, b: Frame, t: number): Frame => {
  const mix = (v: number, w: number) => v + (w - v) * t
  return { x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z), wide: mix(a.wide, b.wide), tall: mix(a.tall, b.tall) }
}

// A wave reaches off center. The smallest circle containing both reaches may need more than the larger diameter.
function together(a: Frame, b: Frame): Frame {
  const gap = Math.hypot(b.x - a.x, b.z - a.z)
  const wide = Math.max(a.wide, b.wide, gap + (a.wide + b.wide) / 2)
  const { x, z } = gap ? blend(a, b, (wide - a.wide) / (2 * gap)) : a
  return { x, z, wide, y: Math.max(a.y, b.y), tall: Math.max(a.tall, b.tall) }
}

const equal = (a: Frame, b: Frame) => a.x === b.x && a.y === b.y && a.z === b.z && a.wide === b.wide && a.tall === b.tall

/** Keep the current picture as the starting point even if a slider or another tap interrupts a move. */
export function framing(move: CharacterMove | undefined, person: Person) {
  let current = reach(move, person), start = current, end = current, elapsed = 0
  let outgoing: Frame | undefined, remaining = 0
  function aim(next: Frame) {
    if (equal(end, next)) return
    start = current
    end = next
    elapsed = 0
  }
  function advance(seconds: number, speed: number, width: number, height: number, reduced: boolean) {
    if (outgoing && (remaining -= seconds) <= 0) {
      // The slowest run sways above the speed it was asked for, and up to 2.5 m/s all of them need the same room.
      const pace = move?.name === 'run' ? Math.max(2.5, move.speed ?? 3) : 2.5
      if (speed <= pace + 0.15) {
        outgoing = undefined
        aim(reach(move, person))
      }
    }
    if (current === end || !width || !height) return
    const t = Math.min(1, (elapsed += seconds) / DURATION)
    const next = t === 1 ? end : blend(start, end, t * t * (3 - 2 * t))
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
        if (fits(blend(current, next, mid))) low = mid
        else high = mid
      }
      current = blend(current, next, low)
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
      const wanted = reach(move, person)
      aim(outgoing ? together(outgoing, wanted) : wanted)
    },
    resize(who: Person) {
      person = who
      const wanted = reach(move, person)
      aim(outgoing ? together(outgoing, wanted) : wanted)
    },
    /** Slow pictures take the same path as sixty in a second, so the camera meets a rising hand at the same moment on every device. */
    step(seconds: number, speed: number, width: number, height: number, reduced: boolean) {
      const before = current
      for (let left = seconds; left > 1e-9; left -= TICK) advance(Math.min(TICK, left), speed, width, height, reduced)
      return current !== before
    },
  }
}
