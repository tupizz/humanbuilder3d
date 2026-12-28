/** What is finer than the cloth's triangles, as a height over its rest shape in metres: folds, which come and go with the pose, and the seam of a hem. */
import type { Vec3 } from '../person/vec.ts'
import { smooth } from './drape.ts'

/** One fold, as a bent stroke over the cloth unrolled round the trunk: `turn` in degrees from the front to the person's left, `y` in metres. `pit` when an arm makes it, not the trunk. */
export interface Fold { from: [turn: number, y: number]; to: [turn: number, y: number]; sag: number; width: number; depth: number; pit: boolean }

/** `axis` is how far ahead of zero the middle of the cloth lies. */
export interface Folds { strokes: Fold[]; axis: number; radius: number }

/** `pit` is the height of the armpits, `waist` where the cloth is narrowest, `bust` where the chest stands out most, `loose` how far the cloth stands off the skin. */
export interface Hang { pit: number; waist: number; bust: number; hem: number; axis: number; radius: number; loose: (turn: number, y: number) => number }

/** Cloth folds where it is loose: from the armpit past the chest, and round the waist. No two people are alike in it, nor are left and right. */
export function shirtFolds({ pit, waist, bust, hem, axis, radius, loose }: Hang): Folds {
  // a number of this body alone, from 0 to 1
  let n = 0
  const own = () => { const v = Math.sin(++n * 12.9898 + radius * 731 + waist * 377 + bust * 119) * 43758.5453; return v - Math.floor(v) }
  const strokes: Fold[] = [], w = (s: number) => waist + s * (waist - hem)
  const add = (pits: boolean, from: Fold['from'], to: Fold['to'], width: number, depth: number) => {
    const free = Math.max(loose(from[0] * 0.3 + to[0] * 0.7, from[1] * 0.3 + to[1] * 0.7), loose((from[0] + to[0]) / 2, (from[1] + to[1]) / 2))
    strokes.push({ from, to, sag: -0.004 - 0.012 * own(), width: width * (0.85 + 0.6 * own()), depth: depth * smooth(0.006, 0.04, free) * (0.45 + 0.75 * own()), pit: pits })
  }
  for (const side of [1, -1]) {
    const few = own() < 0.5 ? 1 : 2
    for (let i = 0; i < few; i++) {
      add(true, [side * (62 + 12 * own()), pit + 0.03 - 0.04 * i], [side * (24 + 26 * own()), bust - 0.02 - (0.05 + 0.03 * own()) * i], 0.014, 0.003)
      add(true, [side * (112 + 10 * own()), pit + 0.03 - 0.03 * i], [side * (142 + 18 * own()), pit - 0.03 - 0.06 * own() - 0.05 * i], 0.014, 0.003)
    }
    for (let i = 0; i < 2; i++) {
      const y = w(0.35 * own() - 0.35 * i)
      add(false, [side * (88 + 16 * own()), y], [side * (18 + 40 * own()), y - (0.02 + 0.09 * own()) * (waist - hem) / 0.2], 0.015, 0.0042)
    }
    add(false, [side * (96 + 10 * own()), w(0.2 * own())], [side * (145 + 25 * own()), w(0.3 * own() - 0.1)], 0.015, 0.0038)
  }
  return { axis, radius, strokes }
}

/** How strongly the folds show in a pose: those of each armpit in front and behind, those of the waist on each side, the break over each shoe. 1 is a person who stands. */
export type Live = [leftFront: number, leftBack: number, rightFront: number, rightBack: number, left: number, right: number, leftShoe: number, rightShoe: number]
export const STILL: Live = [1, 1, 1, 1, 1, 1, 1, 1]
/** Of a point of the cloth at rest, how much the armpits', the waist's and the shoes' folds count. */
export function shareAt([x, , z]: Vec3, axis: number, live: Live): [pit: number, waist: number, shoe: number] {
  const left = smooth(-0.05, 0.05, x), front = smooth(-0.04, 0.04, z - axis)
  return [left * (front * live[0] + (1 - front) * live[1]) + (1 - left) * (front * live[2] + (1 - front) * live[3]), left * live[4] + (1 - left) * live[5], left * live[6] + (1 - left) * live[7]]
}

const TURN = Math.PI / 180
/** Height at a point of the cloth at rest of the folds that the arms make and those of the trunk. */
export function foldAt({ strokes, axis, radius }: Folds, [x, y, z]: Vec3): [pit: number, waist: number] {
  const turn = Math.atan2(x, z - axis)
  const h: [number, number] = [0, 0]
  for (const s of strokes) {
    const ax = s.from[0] * TURN, bx = s.to[0] * TURN, ux = (bx - ax) * radius, uy = s.to[1] - s.from[1], l2 = ux * ux + uy * uy
    let d = turn - ax
    d -= 2 * Math.PI * Math.round(d / (2 * Math.PI))
    const px = d * radius, py = y - s.from[1], t = (px * ux + py * uy) / l2, l = Math.sqrt(l2)
    // across the stroke, which sags in the middle, thins out and widens towards its end
    const off = (px * uy - py * ux) / l * (ux < 0 ? 1 : -1) - s.sag * 4 * t * (1 - t), wide = s.width * (0.75 + 0.7 * t), q = off / wide
    if (t < -0.1 || t > 1.05 || Math.abs(q) > 4) continue
    // a ridge with a sharper valley beneath it
    h[s.pit ? 0 : 1] += s.depth * smooth(-0.1, 0.12, t) * smooth(1.05, 0.45, t) * (Math.exp(-q * q) - 0.6 * Math.exp(-((q + 1.5) ** 2) / 0.55))
  }
  return h
}

/** The folds unrolled round the trunk, armpits and waist side by side, `WIDE` texels to a turn from the back on, `HIGH` from `low` to `high`: what a shader reads. */
export const WIDE = 512, HIGH = 256
export interface Relief { heights: Float32Array; low: number; high: number; axis: number }
export function unroll(folds: Folds, low: number, high: number): Relief {
  const heights = new Float32Array(WIDE * HIGH * 2)
  for (let j = 0; j < HIGH; j++) for (let i = 0; i < WIDE; i++) {
    const a = ((i + 0.5) / WIDE - 0.5) * 2 * Math.PI
    heights.set(foldAt(folds, [Math.sin(a), low + ((j + 0.5) / HIGH) * (high - low), folds.axis + Math.cos(a)]), (j * WIDE + i) * 2)
  }
  return { heights, low, high, axis: folds.axis }
}

/**
 * Trousers break where they meet the shoe: a soft ridge in front that sags in the middle, `hem` above the floor, the ankles at depth `ankle`, and `over` it a weaker one.
 * The left leg and the right one each fall in their own way.
 */
export const BREAK = { width: 0.013, left: { up: 0.055, tilt: 0.3, sag: 3, depth: 0.0044, over: 0.45 }, right: { up: 0.064, tilt: -0.1, sag: 4, depth: 0.0034, over: 0 } }
export function breakAt([x, y, z]: Vec3, hem: number, ankle: number, foot: number): number {
  const leg = x > 0 ? BREAK.left : BREAK.right, out = Math.abs(x) - foot, q = (y - hem - leg.up + leg.tilt * out - leg.sag * out * out) / BREAK.width
  return leg.depth * smooth(-0.02, 0.05, z - ankle) * (Math.exp(-q * q) - 0.7 * Math.exp(-((q + 1.6) ** 2) / 0.8) + leg.over * Math.exp(-((q - 3.2) ** 2) / 1.7))
}

/** One line of stitching 20 mm from the edge draws the cloth in. */
export const SEAM = 0.02
export const seamAt = (fromEdge: number) => -0.0011 * Math.exp(-(((fromEdge - SEAM) / 0.0016) ** 2)) + 0.0004 * smooth(SEAM + 0.001, SEAM - 0.002, fromEdge)
