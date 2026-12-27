// The lower nose as named curves round the nostril: crease of the wing, wing and tip, rim, opening.
// Half a nose, person's left. Every loop runs from the bridge over the wing to the lip.
import { lerp, mix, smoothstep, type V3 } from './math.ts'
import type { landmarks } from './landmarks.ts'
import type { Shape } from './shape.ts'

// Drawn once for an ordinary nose, millimetres from the base of the columella (subnasale).
// Points: 0 midline, 1 dorsal edge, 2 dome, 3-4 upper wing, 5 widest, 6 back of the wing, 7 its foot, 8-9 sill,
// 10 foot of the columella, 11 midline.
const drawn = {
  crease: [[0, 18.5, 14.2], [4.2, 18.3, 12.8], [9, 17.2, 7.2], [12.6, 14.8, 1.4], [15.8, 11.4, -4.2], [17.5, 6, -8.6],
    [17.2, 0.6, -9.4], [15.7, -3.2, -7.4], [12.4, -4.6, -4.6], [8.6, -4.4, -2.4], [5, -4, -0.2], [0, -3.6, -0.6]],
  inside: [[0, 14, 16.4], [3.9, 14, 15.6], [8.2, 13.4, 11.4], [12.6, 12.4, 6.8], [15.9, 10.2, 1.8], [17.6, 5.8, -3.2],
    [16.9, 1.4, -5.8], [15, -1.4, -5.8], [11.6, -2.3, -3.8], [8.2, -2, -1.6], [4.6, -1.2, 0], [0, 0, 0]],
  wing: [[0, 10, 17.2], [3.8, 10, 16.9], [8, 9.8, 13.8], [12.2, 8.6, 9.2], [15.7, 7, 4], [17.4, 4.6, -0.8],
    [16.8, 1.8, -3.8], [14.6, -0.3, -4.2], [11.2, -0.9, -2.2], [8, -0.8, 0.2], [4.6, -0.4, 2.8], [0, 0.1, 4.2]],
  rim: [[0, 3.9, 14.2], [3.4, 3.9, 14], [6.9, 3.8, 12.6], [10.5, 3.9, 9], [13.7, 3.3, 4.8], [15.1, 2.1, 0.4],
    [14.6, 0.5, -1.8], [13, -0.3, -2.2], [10.6, -0.4, -1], [8, -0.2, 1.2], [4.8, 0.3, 4.6], [0, 1.4, 9.2]],
  opening: [[3.1, 3.7, 11.0], [4.3, 4, 11.7], [6.2, 4.3, 10.9], [8.8, 4.3, 8.6], [11.2, 3.7, 5.4], [12.2, 2.7, 2.2],
    [12, 1.8, 0.2], [11, 0.9, -0.5], [9.6, 0.6, 0], [7.6, 0.9, 1.7], [5, 1.4, 4.9], [3.4, 2.6, 8.4]],
} satisfies Record<string, V3[]>

export type NoseLoop = keyof typeof drawn
const HALF = 17.4, TIP: V3 = [0, 10, 17.5]
export const WIDEST = 5

export function noseCurves(s: Shape, { prn, sn, al }: ReturnType<typeof landmarks>, bridge: V3) {
  const wide = al[0] / HALF, tall = s.noseHeight / 52
  const ahead = (prn[2] - sn[2]) / TIP[2], rise = prn[1] - sn[1] - TIP[1] * tall
  const above = (bridge[1] - prn[1]) / 15.6
  const tip = s.tipWidth / 15
  const place = ([x, y, z]: V3, k: number): V3 => {
    const front = smoothstep(4, 15, z), wing = Math.exp(-(((k - 5) / 2) ** 2))
    const up = y > TIP[1] && k < 5 ? TIP[1] * tall + (y - TIP[1]) * lerp(tall, above, smoothstep(4, 1, k)) : y * tall
    return [
      x && x * lerp(wide, tip, front * 0.75) + (y < TIP[1] ? s.alarFlare * wing * 0.7 : 0),
      sn[1] + up + (z / TIP[2]) * rise * lerp(0.4, 1, smoothstep(3, 10, y)) + s.wingHeight * wing * 0.7 * smoothstep(-6, 4, z),
      sn[2] + z * (z > 0 ? ahead : wide),
    ]
  }
  const loop = (name: NoseLoop) => drawn[name].map((p, k) => {
    const q = place(p, k)
    // The back of the nose follows its own bridge line down to the tip.
    if (k > 1 || (name !== 'crease' && name !== 'inside')) return q
    const line = mix(place(drawn.wing[0], 0), bridge, name === 'crease' ? 0.54 : 0.26)
    return [q[0], k ? line[1] - 0.2 : line[1], line[2] + (name === 'inside' ? 0.5 : 0.3) - (k ? 0.8 + 0.5 * above : 0)] as V3
  })
  // Up into the nostril: it widens behind the rim and then narrows.
  const opening = loop('opening')
  const middle = opening.reduce((c, p): V3 => [c[0] + p[0] / opening.length, c[1] + p[1] / opening.length, c[2] + p[2] / opening.length], [0, 0, 0])
  const tube = (size: number, up: number, back: number) => opening.map((p): V3 => {
    const q = mix(middle, p, size)
    return [Math.max(1.6, q[0]), q[1] + up, q[2] - back]
  })
  return { loop, tube }
}
