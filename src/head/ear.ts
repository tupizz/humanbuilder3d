// The ear as a relief over its own plane, drawn with named curves: helix and its root, scapha, the bowl with its
// border (the inner edge of the antihelix), the fork, tragus, antitragus, canal and lobe.
import { clamp, lerp, smoothstep, type V3 } from './math.ts'
import type { Shape } from './shape.ts'

type P2 = [back: number, up: number]

// A left ear seen from the side, millimetres from the tragion, for an ear 62 long and 34 wide.
// The outline starts where the helix leaves the head, runs down the front, round the lobe and up the back.
const outline: P2[] = [
  [2, 19], [-0.5, 14.5], [-2, 11], [-2.8, 7.5], [-3, 4], [-3, 0.5], [-2.8, -3], [-2, -7], [-1, -11], [0, -15.5], [1, -20], [1.6, -24.5],
  [3.6, -28.8], [7.4, -31.2], [12.2, -31], [16.4, -28.4], [19.4, -24.2], [21.2, -19.2], [22.8, -13.8], [25, -8.2], [27.6, -2.2], [30, 4.2],
  [31.3, 10.5], [31, 17], [28.5, 23.5], [23.5, 28.6], [16.5, 30.8], [8.5, 27.5],
]
// 1 where the ear runs straight into the cheek, 0 where its edge stands free.
export const attached = outline.map((_, i) => [0.35, 0.75, 1, 1, 1, 1, 1, 1, 1, 0.95, 0.8, 0.55, 0.25, 0.06][i] ?? 0)
const lobe = outline.map(([, v]) => smoothstep(-17, -27, v))

const helix: P2[] = [[12, 4], [7, 6.5], [2.5, 10.5], [2.6, 16], [5.5, 22], [10.5, 26.2], [16.5, 27.9], [22.5, 25.9], [26.6, 21.4], [28.3, 16.2], [28.4, 10.4], [27, 4.4], [24.4, -1.8], [21.6, -8]]
const scapha: P2[] = [[13.5, 23.8], [18.6, 23], [22.6, 19.2], [24, 13.6], [23.6, 7.6], [21.8, 1], [19.6, -5.4], [17.6, -11]]
const bowl: P2[] = [[4, 9.8], [8.5, 13.6], [13.6, 13], [17, 8.4], [17.4, 1.2], [15, -5.6], [11, -9.4], [7.6, -13], [4.8, -11.6], [4.2, -6.5], [3.8, 0], [3.4, 5]]
const fossa: P2[] = [[8.5, 19.2], [13, 18.4], [16.4, 16.4]]
export const CANAL: P2 = [6.4, -2.6]

/** Distance to a line of points and how far along it the nearest place is, 0..1. */
function nearest(line: P2[], u: number, v: number, closed = false): [distance: number, along: number] {
  let best = Infinity, along = 0
  const n = closed ? line.length : line.length - 1
  for (let i = 0; i < n; i++) {
    const a = line[i], b = line[(i + 1) % line.length]
    const du = b[0] - a[0], dv = b[1] - a[1]
    const t = clamp(((u - a[0]) * du + (v - a[1]) * dv) / (du * du + dv * dv), 0, 1)
    const d = Math.hypot(u - a[0] - du * t, v - a[1] - dv * t)
    if (d < best) (best = d), (along = (i + t) / n)
  }
  return [best, along]
}

function inside(line: P2[], u: number, v: number): boolean {
  let odd = false
  for (let i = 0, j = line.length - 1; i < line.length; j = i++) {
    const [a, b] = [line[i], line[j]]
    if (a[1] > v !== b[1] > v && u < ((b[0] - a[0]) * (v - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd
  }
  return odd
}

const hill = (d: number, width: number) => Math.exp(-((d / width) ** 2))

export const SPOKES = outline.length

/** Rings of [outwards, up, back] from the skin of the head, round the free edge and in to the canal. */
export function earRings(s: Shape): { rings: V3[][]; canalFrom: number } {
  const plane = (u: number) => lerp(0.7, 17.5, smoothstep(-4, 30, u))
  const height = (u: number, v: number) => {
    const [dh, ah] = nearest(helix, u, v), [ds, as] = nearest(scapha, u, v), [df] = nearest(fossa, u, v)
    const [db] = nearest(bowl, u, v, true)
    const depth = inside(bowl, u, v) ? db : -db
    // The helix starts as a low bar inside the bowl, is highest over the top and fades out above the lobe.
    const rim = (3.6 + 0.9 * s.helixRoll) * smoothstep(0, 0.12, ah) * lerp(1, 0.55, smoothstep(0.7, 1, ah))
    const along = Math.min(1, smoothstep(-0.02, 0.2, as) * 1.2) * smoothstep(1, 0.8, as)
    let w = plane(u) + rim * hill(dh, 2.5)
    w -= (5.4 + 0.8 * s.helixRoll) * along * hill(ds, 2.9)
    w += (4.4 + 1.3 * s.antihelix) * hill(depth + 2.9, 2.5) * smoothstep(2, 9, u) * smoothstep(-13, -5, v)
    w -= 5.6 * hill(df, 2.7)
    w -= (plane(u) + 1.6 + 1.2 * s.conchaDepth) * smoothstep(-0.8, 3.2, depth)
    w += 3.6 * hill(nearest(helix.slice(0, 3), u, v)[0], 2) * smoothstep(0, 2, depth)
    w += (8.5 + 1.2 * s.tragus) * Math.exp(-(((u - 2) / 2.9) ** 2) - ((v + 1.6) / 5.2) ** 2)
    w += (7.6 + 1.6 * s.antihelix) * Math.exp(-(((u - 13.6) / 3.2) ** 2) - ((v + 11.8) / 2.9) ** 2)
    w -= 1.6 * smoothstep(-17, -25, v)
    return w
  }
  const held = clamp(-s.earLobe, 0, 1), hangs = clamp(s.earLobe, 0, 2)
  const edge = outline.map(([u, v], i): P2 => {
    const wide = 1 + 0.08 * s.earTop * smoothstep(5, 22, v)
    const low = lobe[i]
    return [u * wide - low * (u - 6) * 0.12 * held, v + low * (held * 5 - hangs * 1.8 - 2.2 * s.ageing) + (u > 20 ? 1 : 0) * s.earTop * -0.5]
  })
  const alongU = s.earBreadth / 32.5, alongV = s.earLength / 61.6, out = s.earProtrusion / 21
  const tilt = (s.earLean * Math.PI) / 180, cos = Math.cos(tilt), sin = Math.sin(tilt)
  const place = (u: number, v: number, w: number): V3 => {
    const su = u * alongU, sv = v * alongV
    return [w * lerp(1, out, smoothstep(2, 9, w)), sv * cos - su * sin, -(su * cos + sv * sin)]
  }
  const middle: P2 = [10, -1]
  const behind = (size: number, share: number, w: (u: number) => number, forward: number, flat: number) => edge.map(([u, v], i): V3 => {
    const free: P2 = [lerp(middle[0], u, size), lerp(middle[1], v, size)]
    const a = attached[i]
    return place(lerp(free[0], u - forward, a), lerp(free[1], v, a), lerp(w(u) * share, flat, a))
  })
  const rings = [
    behind(0.6, 1, () => 0.6, 2.6, 0),
    behind(0.74, 0.5, plane, 1.7, 0.1),
    behind(0.94, 1, (u) => plane(u) - 4.6, 0.8, 0.3),
    behind(0.998, 1, (u) => plane(u) - 1.6, 0.2, 0.6),
  ]
  for (const size of [0.965, 0.905, 0.84, 0.77, 0.69, 0.6, 0.51, 0.42, 0.33, 0.24, 0.16]) {
    rings.push(edge.map(([u, v]): V3 => {
      const p: P2 = [lerp(CANAL[0], u, size), lerp(CANAL[1], v, size)]
      return place(p[0], p[1], height(p[0], p[1]))
    }))
  }
  const canalFrom = rings.length
  for (const [size, w] of [[0.11, -4.5], [0.09, -9]]) {
    rings.push(edge.map(([u, v]): V3 => place(lerp(CANAL[0], u, size), lerp(CANAL[1], v, size), w)))
  }
  return { rings, canalFrom }
}
