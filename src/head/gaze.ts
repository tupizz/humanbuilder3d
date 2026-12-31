// Where a face looks and when it blinks. The eyes jump and rest, the head comes after them, and while the head turns
// the eyes hold their place. Degrees and metres; yaw is positive to the person's left, pitch upwards.
import { createRng } from '../person/rng.ts'
import { clamp, type V3 } from './math.ts'

export type Turn = { yaw: number; pitch: number }
/** `eyes` turn inside the head, left first; `shut` is how far the lids are closed, 0..1. */
export type Look = { head: Turn & { roll: number }; eyes: [Turn, Turn]; shut: number }
/** What there is to look at, in the space of the resting head. */
export type Sight = { viewer?: V3; finger?: V3 }
/** What an expression asks of the eyes: how the head is held, how far beside the viewer they would rather look, in degrees, and whether to blink now. */
export type Feels = { head: Look['head']; aside: Turn; blink: boolean }
export type Face = { eyes: readonly [V3, V3]; pivot: V3 }

const TICK = 1 / 240, DEG = 180 / Math.PI
const ease = (t: number) => t ** 3 * (10 - 15 * t + 6 * t * t)

/** Turns a vector the way the head turns: roll, then pitch, then yaw. */
export function turned([x, y, z]: V3, { yaw, pitch, roll = 0 }: Turn & { roll?: number }): V3 {
  const [a, b, c] = [yaw / DEG, -pitch / DEG, roll / DEG]
  const [x1, y1] = [x * Math.cos(c) - y * Math.sin(c), x * Math.sin(c) + y * Math.cos(c)]
  const [y2, z2] = [y1 * Math.cos(b) - z * Math.sin(b), y1 * Math.sin(b) + z * Math.cos(b)]
  return [x1 * Math.cos(a) + z2 * Math.sin(a), y2, z2 * Math.cos(a) - x1 * Math.sin(a)]
}
export function unturned([x, y, z]: V3, { yaw, pitch, roll }: Look['head']): V3 {
  const [a, b, c] = [-yaw / DEG, pitch / DEG, -roll / DEG]
  const [x1, z1] = [x * Math.cos(a) + z * Math.sin(a), z * Math.cos(a) - x * Math.sin(a)]
  const [y2, z2] = [y * Math.cos(b) - z1 * Math.sin(b), y * Math.sin(b) + z1 * Math.cos(b)]
  return [x1 * Math.cos(c) - y2 * Math.sin(c), x1 * Math.sin(c) + y2 * Math.cos(c), z2]
}
const towards = (from: V3, to: V3): Turn & { far: number } => {
  const [x, y, z] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]]
  return { yaw: Math.atan2(x, z) * DEG, pitch: Math.atan2(y, Math.hypot(x, z)) * DEG, far: Math.hypot(x, y, z) }
}

/** Lids: 80 ms to shut, 50 held, 250 to open and a slow last bit of 150. */
function lids(t: number) {
  if (t < 0.08) return ease(t / 0.08)
  if (t < 0.13) return 1
  if (t < 0.38) return 1 - 0.92 * ease((t - 0.13) / 0.25)
  return t < 0.53 ? 0.08 * (1 - ease((t - 0.38) / 0.15)) : 0
}

/** How one person looks: the reach of the eyes alone, the share of the head, and the seconds before the eyes set off. */
function habits(seed: number, old: number) {
  const own = createRng(seed, 'gaze.own')
  return { own, alone: own.range(6, 14), share: own.range(0.45, 0.75), late: own.range(0.15, 0.24) + 0.05 * old }
}
/** Seconds from something new to look at until the head follows the eyes, so that a gesture can wait for the gaze.
 * The neck is a slow spring: its turn shows about 0.07 s after the eyes set off. */
export const headFollows = (seed: number, old = 0) => habits(seed, old).late + 0.07

export function createGaze(seed: number, face: Face, old = 0) {
  const { own, alone, share, late } = habits(seed, old), rest = createRng(seed, 'gaze.rest'), blink = createRng(seed, 'gaze.blink'), follow = createRng(seed, 'gaze.follow')
  const waves = Array.from({ length: 6 }, () => [own.range(0.05, 0.16) * 2 * Math.PI, own.range(0, 2 * Math.PI)])
  const between: V3 = [0, (face.eyes[0][1] + face.eyes[1][1]) / 2, (face.eyes[0][2] + face.eyes[1][2]) / 2]

  let now = 0, spare = 0
  const line = { yaw: 0, pitch: 0, far: 2 } // the line of sight in the room
  let jump: { from: Turn; to: Turn; start: number; long: number } | undefined, landed = 0
  let place: Turn = { yaw: 0, pitch: 0 }, onViewer = true, turnOver = rest.range(1.5, 3), nextPoint = 0.4
  let finger: V3 | undefined, seen = 0, gone = -9, before: Turn | undefined
  const speed = { yaw: 0, pitch: 0 }
  let bored = 0, glance = -1
  let blinkStart = -9, nextBlink = 0.6 + 2.5 * blink.next()
  const slow = 1 + 0.25 * old
  const neck = { yaw: 0, pitch: 0 }, pace = { yaw: 0, pitch: 0 }
  const look: Look = { head: { yaw: 0, pitch: 0, roll: 0 }, eyes: [{ yaw: 0, pitch: 0 }, { yaw: 0, pitch: 0 }], shut: 0 }

  const wait = () => clamp(Math.exp(1.24 + 0.55 * blink.normal()), 0.9, 11)
  const startBlink = () => {
    blinkStart = now
    nextBlink = now + (blink.next() < 0.1 ? 0.7 : wait())
  }

  /** With nothing in hand: some seconds with the viewer, then a moment elsewhere. */
  function wander(viewer: V3 | undefined, aside: Turn | undefined): Turn & { far: number } {
    if (now >= turnOver) {
      onViewer = !onViewer
      turnOver = now + (onViewer ? clamp(3.3 + 0.7 * rest.normal(), 1.8, 4.8) : rest.range(0.7, 2.3))
      nextPoint = now
    }
    if (now >= nextPoint) {
      nextPoint = now + clamp(0.25 - 0.55 * Math.log(1 - rest.next()), 0.25, 2)
      // On the viewer the eyes go between the eyes and the mouth; elsewhere they rest low and to one side more than above.
      if (onViewer) place = { yaw: rest.range(-1, 1), pitch: rest.range(-1.6, 0.6) }
      else if (Math.hypot(place.yaw, place.pitch) < 7) place = { yaw: (rest.next() < 0.5 ? -1 : 1) * rest.range(8, 20), pitch: rest.range(-13, 4) }
      else place = { yaw: place.yaw + rest.range(-4, 4), pitch: place.pitch + rest.range(-3, 3) }
    }
    const to = viewer && towards(between, viewer), near = to && Math.abs(to.yaw) < 40 ? to : { yaw: 0, pitch: 0, far: 2 }
    return { yaw: near.yaw + place.yaw + (aside?.yaw ?? 0), pitch: near.pitch + place.pitch + (aside?.pitch ?? 0), far: onViewer ? near.far : 1.5 }
  }

  function tick(sight: Sight, felt: Feels | undefined) {
    now += TICK
    if (sight.finger) {
      if (!finger) (seen = now), (bored = now + follow.range(4, 7)), (before = undefined)
      finger = sight.finger
      gone = now
    } else if (finger && now - gone > 0.35 + 0.6 * late) {
      finger = undefined
      ;(onViewer = true), (turnOver = now + rest.range(1.5, 3)), (nextPoint = now)
    }

    // What is wanted now, and how fast it moves.
    const noticed = finger && now - seen > late, hold = noticed && now > glance
    let goal: Turn & { far: number }
    if (hold) {
      goal = towards(between, finger!)
      goal.yaw = clamp(goal.yaw, -58, 58)
      goal.pitch = clamp(goal.pitch, -42, 32)
      for (const k of ['yaw', 'pitch'] as const) speed[k] += (clamp(before ? (goal[k] - before[k]) / TICK : 0, -60, 60) - speed[k]) * (TICK / 0.07)
      before = { yaw: goal.yaw, pitch: goal.pitch }
      const still = Math.hypot(speed.yaw, speed.pitch) < 3
      if (!still) bored = Math.max(bored, now + 2.5)
      if (now > bored) {
        // Nobody looks at one finger for ever.
        glance = now + follow.range(0.6, 1.4)
        bored = glance + follow.range(3, 6)
        ;(onViewer = true), (turnOver = glance + 1), (nextPoint = now)
      }
    } else {
      goal = wander(sight.viewer, felt?.aside)
      speed.yaw = speed.pitch = 0
      before = undefined
    }

    if (jump) {
      const t = (now - jump.start) / jump.long, s = ease(clamp(t, 0, 1))
      line.yaw = jump.from.yaw + (jump.to.yaw - jump.from.yaw) * s
      line.pitch = jump.from.pitch + (jump.to.pitch - jump.from.pitch) * s
      if (t >= 1) (jump = undefined), (landed = now)
    } else {
      line.yaw += speed.yaw * 0.92 * TICK
      line.pitch += speed.pitch * 0.92 * TICK
      const off = Math.hypot(goal.yaw - line.yaw, goal.pitch - line.pitch), quiet = now - landed
      if ((off > 2.5 && quiet > 0.14) || (off > 0.5 && quiet > 0.28)) {
        const long = 0.021 + 0.0022 * off
        jump = { from: { ...line }, to: { yaw: goal.yaw + speed.yaw * long, pitch: goal.pitch + speed.pitch * long }, start: now, long }
        if (off > 14 && now - blinkStart > 0.8 && blink.next() < (off > 30 ? 0.9 : 0.3)) startBlink()
      }
    }
    line.far += (goal.far - line.far) * (TICK / 0.09)

    // The head takes a share of what is left beyond the reach of the eyes alone, on a slow spring.
    const part = (v: number, free: number) => 0.14 * v + Math.sign(v) * share * Math.max(0, Math.abs(v) - free)
    const want = { yaw: clamp(part(line.yaw, alone), -26, 26), pitch: clamp(part(line.pitch, alone * 0.8), -15, 11) }
    const rate = 6.5 / slow
    for (const k of ['yaw', 'pitch'] as const) {
      pace[k] += (rate * rate * (want[k] - neck[k]) - 2 * rate * pace[k]) * TICK
      neck[k] += pace[k] * TICK
    }
    if (now >= nextBlink) startBlink()
  }

  function settle(felt: Feels | undefined) {
    const wave = (i: number, size: number) => size * Math.sin(waves[i][0] * now + waves[i][1])
    look.head.yaw = neck.yaw + wave(0, 0.35) + wave(1, 0.2)
    look.head.pitch = neck.pitch + wave(2, 0.25) + wave(3, 0.15)
    look.head.roll = -0.1 * neck.yaw + wave(4, 0.25) + wave(5, 0.15)
    if (felt) for (const k of ['yaw', 'pitch', 'roll'] as const) look.head[k] += felt.head[k]
    const point = turned([0, 0, line.far], line).map((v, k) => v + between[k]) as V3
    face.eyes.forEach((eye, i) => {
      const at = turned(eye.map((v, k) => v - face.pivot[k]) as V3, look.head).map((v, k) => v + face.pivot[k])
      const to = towards([0, 0, 0], unturned(point.map((v, k) => v - at[k]) as V3, look.head))
      look.eyes[i].yaw = clamp(to.yaw, -38, 38)
      look.eyes[i].pitch = clamp(to.pitch, -34, 24)
    })
    look.shut = lids((now - blinkStart) / slow)
    return look
  }

  return {
    /** The face after `delta` seconds. The object is used again by the next call. */
    advance(delta: number, sight: Sight, felt?: Feels): Look {
      // one that is on its way does not begin again
      if (felt?.blink && now - blinkStart > 0.6 * slow) startBlink()
      spare += delta
      while (spare >= TICK - 1e-9) {
        tick(sight, felt)
        spare -= TICK
      }
      return settle(felt)
    },
  }
}
export type Gaze = ReturnType<typeof createGaze>
