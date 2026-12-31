import { describe, expect, it } from 'vitest'
import { createGaze, type Feels, type Look, type Sight } from './gaze.ts'
import type { V3 } from './math.ts'

const face = { eyes: [[0.032, 1.62, 0.09], [-0.032, 1.62, 0.09]] as [V3, V3], pivot: [0, 1.58, 0] as V3 }
const viewer: V3 = [0, 1.62, 2]
const people = Array.from({ length: 20 }, (_, i) => i + 1)

/** Everything one person does while `sight` says what there is to see. */
function watch(seed: number, seconds: number, sight: (t: number) => Sight, fps = 120, old = 0) {
  const gaze = createGaze(seed, face, old), looks: (Look & { t: number })[] = []
  for (let i = 1; i <= seconds * fps; i++) {
    const { head, eyes: [left, right], shut } = gaze.advance(1 / fps, sight(i / fps))
    looks.push({ t: i / fps, head: { ...head }, eyes: [{ ...left }, { ...right }], shut })
  }
  return looks
}
const alone = () => ({ viewer })
/** Where the line of sight of the left eye points in the room, degrees to her left; the head turns and carries the eye. */
const sideways = (l: Look) => l.eyes[0].yaw + l.head.yaw
const blinks = (looks: Look[]) => looks.filter((l, i) => i && l.shut >= 0.5 && looks[i - 1].shut < 0.5).length

describe('a face that looks', () => {
  it('does the same again for the same seed, at any frame rate, and something else for another seed', () => {
    const slow = watch(4, 20, alone, 30), fast = watch(4, 20, alone, 120)
    slow.forEach((l, i) => {
      expect(l.eyes[0].yaw).toBeCloseTo(fast[i * 4 + 3].eyes[0].yaw, 6)
      expect(l.shut).toBeCloseTo(fast[i * 4 + 3].shut, 6)
    })
    expect(watch(5, 20, alone, 30).map((l) => l.shut)).not.toEqual(slow.map((l) => l.shut))
  })

  it('blinks about fifteen times a minute, unevenly, with both lids shut for a moment', () => {
    const counts = people.map((seed) => blinks(watch(seed, 120, alone)) / 2)
    const mean = counts.reduce((a, b) => a + b) / counts.length
    expect(mean).toBeGreaterThan(11)
    expect(mean).toBeLessThan(20)
    for (const n of counts) expect(n).toBeGreaterThan(6)
    const looks = watch(3, 120, alone), at = looks.filter((l, i) => i && l.shut >= 0.5 && looks[i - 1].shut < 0.5).map((l) => l.t)
    const gaps = at.slice(1).map((t, i) => t - at[i])
    expect(Math.max(...gaps) / Math.min(...gaps)).toBeGreaterThan(2.5)
    expect(Math.max(...looks.map((l) => l.shut))).toBeCloseTo(1, 3)
  })

  it('jumps and rests: the eyes never slide while nothing moves', () => {
    for (const seed of people.slice(0, 6)) {
      const looks = watch(seed, 40, alone), speeds = looks.slice(1).map((l, i) => Math.abs(sideways(l) - sideways(looks[i])) * 120)
      expect(speeds.filter((v) => v > 3).length / speeds.length).toBeLessThan(0.08)
      expect(Math.max(...speeds)).toBeGreaterThan(100)
    }
  })

  it('does not stare: she looks away within six seconds, and comes back', () => {
    for (const seed of people.slice(0, 8)) {
      let since = 0, away = 0
      const looks = watch(seed, 60, alone)
      for (const l of looks) {
        if (Math.abs(sideways(l)) < 5) expect(l.t - since).toBeLessThan(6.5)
        else (since = l.t), away++
      }
      expect(away / looks.length).toBeGreaterThan(0.1)
      expect(away / looks.length).toBeLessThan(0.6)
    }
  })

  it('goes to a finger with the eyes first and a little of the head after, and lands on it', () => {
    const finger: V3 = [0.13, 1.6, 0.34]
    for (const seed of people) {
      const looks = watch(seed, 4, (t) => ({ viewer, finger: t > 1 ? finger : undefined })), after = looks.filter((l) => l.t > 1)
      const eyes = after.find((l) => sideways(l) > 15)!.t, head = after.find((l) => l.head.yaw > 2.5)!.t
      expect(eyes).toBeLessThan(1.6)
      expect(head).toBeGreaterThan(eyes)
      const end = looks.filter((l) => l.t > 2.4 && l.t < 3)
      for (const l of end) {
        expect(l.head.yaw).toBeGreaterThan(2.5)
        expect(l.head.yaw).toBeLessThan(22)
        // the left eye, carried by the turned head, on the finger
        const a = (l.head.yaw * Math.PI) / 180, x = 0.032 * Math.cos(a) + 0.09 * Math.sin(a), z = 0.09 * Math.cos(a) - 0.032 * Math.sin(a)
        expect(Math.abs(sideways(l) - (Math.atan2(finger[0] - x, finger[2] - z) * 180) / Math.PI)).toBeLessThan(2)
      }
    }
  })

  it('keeps up with a finger that moves, and turns the head without jerks', () => {
    const looks = watch(7, 9, (t) => ({ viewer, finger: [0.12 * Math.sin(t * 1.6), 1.62 + 0.05 * Math.sin(t * 2.3), 0.34] }))
    const late = looks.filter((l) => l.t > 1 && l.t < 4).map((l) => Math.abs(sideways(l) - (Math.atan2(0.12 * Math.sin(l.t * 1.6) - 0.03, 0.25) * 180) / Math.PI))
    expect(late.reduce((a, b) => a + b) / late.length).toBeLessThan(5)
    for (let i = 2; i < looks.length; i++) {
      const [a, b, c] = [looks[i - 2], looks[i - 1], looks[i]].map((l) => l.head.yaw)
      expect(Math.abs(c - 2 * b + a) * 120 ** 2).toBeLessThan(1500) // degrees per second squared, below a quick turn of a real head
    }
  })

  it('leaves the finger when it is gone', () => {
    const looks = watch(9, 6, (t) => ({ viewer, finger: t < 2 ? [0.14, 1.62, 0.34] : undefined }))
    expect(sideways(looks.find((l) => l.t > 1.8)!)).toBeGreaterThan(15)
    expect(looks.some((l) => l.t > 2 && l.t < 3.6 && Math.abs(sideways(l)) < 5)).toBe(true)
  })

  it('never rolls an eye out of its reach, wherever the finger goes', () => {
    for (const finger of [[0.5, 1.6, 0.1], [-0.6, 2.2, 0.05], [0, 0.9, 0.2], [0, 1.62, 0.12]] as V3[]) {
      for (const l of watch(2, 3, () => ({ viewer, finger }))) for (const eye of l.eyes) {
        expect(Math.abs(eye.yaw)).toBeLessThanOrEqual(38)
        expect(eye.pitch).toBeLessThanOrEqual(24)
        expect(eye.pitch).toBeGreaterThanOrEqual(-34)
      }
    }
  })

  describe('with an expression', () => {
    const held = { yaw: 0, pitch: 0, roll: 0 }, play = (seed: number, felt: (t: number) => Feels | undefined, sight = alone) => {
      const gaze = createGaze(seed, face), looks: (Look & { t: number })[] = []
      for (let i = 1; i <= 6 * 120; i++) { const { head, eyes: [l, r], shut } = gaze.advance(1 / 120, sight(), felt(i / 120)); looks.push({ t: i / 120, head: { ...head }, eyes: [{ ...l }, { ...r }], shut }) }
      return looks
    }
    it('one that asks for nothing changes nothing', () => expect(play(4, () => ({ head: held, aside: { yaw: 0, pitch: 0 }, blink: false }))).toEqual(play(4, () => undefined)))

    it('the head is held differently and the eyes stay on what they look at', () => {
      const plain = play(4, () => undefined), bent = play(4, () => ({ head: { yaw: -4, pitch: 3, roll: 5 }, aside: { yaw: 0, pitch: 0 }, blink: false }))
      bent.forEach((l, i) => {
        expect(l.head.roll - plain[i].head.roll).toBeCloseTo(5, 6)
        expect(Math.abs(sideways(l) - sideways(plain[i]))).toBeLessThan(1.5)
      })
    })

    it('a blink falls into the turn of the eyes, and not where a finger is followed', () => {
      let fresh = 0
      for (const seed of people) {
        const looks = play(seed, (t) => ({ head: held, aside: t < 2 ? { yaw: 0, pitch: 0 } : { yaw: 12, pitch: 0 }, blink: Math.abs(t - 2) < 1e-9 })), at = looks.findIndex((l) => l.t >= 2)
        const shut = (from: number, to: number) => looks.slice(at + from, at + to).some((l) => l.shut > 0.5)
        // whoever blinked a moment ago does not blink twice
        expect(shut(-72, 48)).toBe(true)
        fresh += +shut(0, 48)
        expect(sideways(looks[at + 60]) - sideways(looks[at - 1])).toBeGreaterThan(6)
      }
      expect(fresh).toBeGreaterThan(people.length / 2)
      const finger = () => ({ viewer, finger: [0, 1.62, 0.4] as V3 }), after = (looks: Look[]) => sideways(looks[400])
      expect(after(play(3, () => ({ head: held, aside: { yaw: 12, pitch: 0 }, blink: false }), finger))).toBeCloseTo(after(play(3, () => undefined, finger)), 6)
    })
  })
})
