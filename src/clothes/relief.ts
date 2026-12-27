/** What is finer than the cloth's triangles, as a height over its rest shape in metres: folds that do not move and the seam of a hem. */
import type { Vec3 } from '../person/vec.ts'
import { smooth } from './drape.ts'

/** One fold, as a bent stroke over the cloth unrolled round the trunk: `turn` in degrees from the front to the person's left, `y` in metres. */
export interface Fold { from: [turn: number, y: number]; to: [turn: number, y: number]; sag: number; width: number; depth: number }

/** `pit` is the height of the armpits, `waist` where the cloth is narrowest, `axis` how far ahead of zero its middle lies. */
export interface Folds { strokes: Fold[]; axis: number; radius: number }

/** Unlike left and right, as cloth on a person who has moved is. */
export function shirtFolds(pit: number, waist: number, hem: number, axis: number, radius: number): Folds {
  const w = (s: number) => waist + s * (waist - hem)
  return { axis, radius, strokes: [
    { from: [64, pit + 0.03], to: [22, pit - 0.012], sag: -0.006, width: 0.013, depth: 0.0026 },
    { from: [68, pit - 0.005], to: [40, pit - 0.09], sag: -0.01, width: 0.013, depth: 0.0022 },
    { from: [-62, pit + 0.02], to: [-16, pit - 0.05], sag: -0.012, width: 0.016, depth: 0.003 },
    { from: [118, pit + 0.03], to: [150, pit - 0.05], sag: -0.012, width: 0.013, depth: 0.003 },
    { from: [-114, pit + 0.02], to: [-158, pit - 0.02], sag: -0.01, width: 0.015, depth: 0.0028 },
    { from: [100, w(0.1)], to: [34, w(-0.16)], sag: -0.016, width: 0.015, depth: 0.0036 },
    { from: [94, w(-0.2)], to: [58, w(-0.3)], sag: -0.008, width: 0.012, depth: 0.0024 },
    { from: [-98, w(-0.06)], to: [-14, w(-0.42)], sag: -0.014, width: 0.017, depth: 0.0038 },
    { from: [-90, w(0.34)], to: [-56, w(0.22)], sag: -0.007, width: 0.012, depth: 0.0022 },
    { from: [102, w(-0.02)], to: [164, w(0.12)], sag: -0.012, width: 0.014, depth: 0.0032 },
    { from: [-100, w(0.2)], to: [-150, w(-0.1)], sag: -0.014, width: 0.016, depth: 0.0034 },
  ] }
}

const TURN = Math.PI / 180
/** Height of the folds at a point of the cloth at rest. */
export function foldAt({ strokes, axis, radius }: Folds, [x, y, z]: Vec3): number {
  const turn = Math.atan2(x, z - axis)
  let h = 0
  for (const s of strokes) {
    const ax = s.from[0] * TURN, bx = s.to[0] * TURN, ux = (bx - ax) * radius, uy = s.to[1] - s.from[1], l2 = ux * ux + uy * uy
    let d = turn - ax
    d -= 2 * Math.PI * Math.round(d / (2 * Math.PI))
    const px = d * radius, py = y - s.from[1], t = (px * ux + py * uy) / l2, l = Math.sqrt(l2)
    // across the stroke, which sags in the middle, thins out and widens towards its end
    const off = (px * uy - py * ux) / l * (ux < 0 ? 1 : -1) - s.sag * 4 * t * (1 - t), wide = s.width * (0.75 + 0.7 * t), q = off / wide
    if (t < -0.1 || t > 1.05 || Math.abs(q) > 4) continue
    // a ridge with a sharper valley beneath it
    h += s.depth * smooth(-0.1, 0.12, t) * smooth(1.05, 0.45, t) * (Math.exp(-q * q) - 0.6 * Math.exp(-((q + 1.5) ** 2) / 0.55))
  }
  return h
}

/** One line of stitching 20 mm from the edge draws the cloth in. */
export const SEAM = 0.02
export const seamAt = (fromEdge: number) => -0.0011 * Math.exp(-(((fromEdge - SEAM) / 0.0016) ** 2)) + 0.0004 * smooth(SEAM + 0.001, SEAM - 0.002, fromEdge)
