// Folds of the skin, cut into the finished surface: lines named by where they run between landmarks,
// each with a groove along it and the fat it holds back on one side. Millimetres, head frame.
import { clamp, lerp, smoothstep, type V3 } from './math.ts'
import type { landmarks } from './landmarks.ts'
import type { Shape } from './shape.ts'

type P2 = [number, number]
type Fold = {
  line: P2[] // seen from the front, person's left
  width: number // of the groove
  deep: number
  full: number // how far the skin stands out beside it, on the left of the line's direction
  reach: number // how broad that is
  ends: P2 // share of the line over which it fades in and out
}

/** Signed distance to the line, positive on the left of its direction, and the share of the way along it. */
function across(line: P2[], x: number, y: number): [distance: number, along: number] {
  let best = Infinity, signed = 0, along = 0
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]]
    const dx = b[0] - a[0], dy = b[1] - a[1]
    const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy), 0, 1)
    const px = x - a[0] - dx * t, py = y - a[1] - dy * t, d = Math.hypot(px, py)
    if (d < best) (best = d), (signed = dx * py - dy * px < 0 ? -d : d), (along = (i + t) / (line.length - 1))
  }
  return [signed, along]
}

/** A soft curve through a few points. */
function curve(points: P2[], steps = 4): P2[] {
  const out: P2[] = []
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b, c, d] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]]
    for (let k = 0; k < steps; k++) {
      const t = k / steps
      out.push([0, 1].map((n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3)) as P2)
    }
  }
  return [...out, points[points.length - 1]]
}

export function foldsOf(s: Shape, { al, sn, sto, en, ex, gn }: ReturnType<typeof landmarks>): (p: V3) => V3 {
  const old = s.ageing, corner = s.mouthWidth / 2, middle = lerp(en[0], ex[0], 0.48)
  const folds: Fold[] = [
    // from the wing of the nose, outwards and down past the corner of the mouth
    { line: curve([[al[0] + 0.5, al[1] + 5], [al[0] + 5, sn[1] - 3], [corner + 6.5, sto[1] + 8], [corner + 9.5, sto[1] - 8], [corner + 8, sto[1] - 20]]),
      width: 3.1, deep: s.nasolabial * 0.75, full: s.nasolabial * 0.65, reach: 8, ends: [0.2, 0.35] },
    // from the corner of the mouth towards the jaw
    { line: curve([[corner + 1.5, sto[1] - 3], [corner + 4.5, sto[1] - 13], [corner + 6, sto[1] - 28]]),
      width: 3.3, deep: 2.4 * old, full: 1.8 * old, reach: 6, ends: [0.15, 0.5] },
    // under the eye: the lower edge of the bag, then the cheek falling away from it
    { line: curve([[ex[0] - 1, en[1] - 9], [middle + 3, en[1] - 13.5], [middle - 7, en[1] - 13.5], [en[0] + 0.5, en[1] - 8]]),
      width: 3.8, deep: 0.35 + 1.5 * old, full: -3 * old * s.bags, reach: 5.5, ends: [0.3, 0.25] },
    // the sinews of the throat
    { line: [[9, gn[1] - 8], [13, gn[1] - 36], [17, gn[1] - 70]], width: 4, deep: -3.4 * old * s.bands, full: 0, reach: 1, ends: [0.3, 0.3] },
  ]
  return (p) => {
    if (p[2] < 0 || p[1] > en[1]) return p
    const x = Math.abs(p[0])
    let push = 0
    for (const { line, width, deep, full, reach, ends } of folds) {
      if (!deep) continue
      const [d, along] = across(line, x, p[1])
      if (Math.abs(d) > 24) continue
      const lasts = smoothstep(0, ends[0], along) * smoothstep(1, 1 - ends[1], along)
      const side = full < 0 ? -d : d
      push += lasts * (Math.abs(full) * Math.exp(-(((side - reach) / reach) ** 2)) * smoothstep(0, 3, side) - deep * Math.exp(-((d / width) ** 2)))
    }
    if (!push) return p
    const out = Math.hypot(p[0], p[2] + 10)
    return [p[0] + (p[0] / out) * push, p[1], p[2] + ((p[2] + 10) / out) * push]
  }
}
