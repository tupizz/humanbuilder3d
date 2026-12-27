// The large form of one head: a skull with named bone shapes, soft tissue of known depth laid over it,
// and the proportions of the person. Millimetres, head frame. Works on points of the template head.
import { clamp, smoothstep, type V3 } from './math.ts'
import type { Shape } from './shape.ts'
import type { landmarks } from './landmarks.ts'

// A bone shape or a fat pad: a smooth push around one place, the same on both sides.
type Push = [centre: V3, radius: V3, move: V3]

// Where soft tissue depth is measured, on the template: [place, female mm, male mm, sd, mm per fat sd].
// Depths: Moritsugui et al. 2022, adults from two regions of Brazil (docs/SOURCES.md).
export const tissue = {
  glabella: [[0, 45, 96], 4.9, 5.9, 0.9, 0.3],
  nasion: [[0, 30, 93], 6.2, 8.1, 1.1, 0.3],
  supraorbital: [[31, 40, 95], 6.5, 8.6, 1.3, 0.5],
  infraorbital: [[31, 3, 89], 5.4, 5.9, 1.5, 0.9],
  lateralOrbit: [[52, 18, 70], 9.1, 8.3, 1.6, 1],
  supraglenoid: [[74, 20, 8], 10.7, 12.8, 1.7, 1],
  zygion: [[71, -2, 42], 7.8, 9.2, 1.8, 1.4],
  malar: [[45, -10, 80], 21.5, 22.8, 2.6, 2.4],
  philtrum: [[0, -33, 103], 13.1, 15.7, 2, 0.3],
  occlusal: [[47, -46, 66], 20.3, 24.5, 3, 3],
  supramentale: [[0, -64, 99], 11.9, 12.9, 1.7, 0.8],
  pogonion: [[0, -78, 101], 9.8, 11.4, 2.2, 1.2],
  menton: [[0, -90, 93], 7, 9, 1.9, 1.3],
  gonion: [[57, -63, 17], 12.9, 18, 4, 4.2],
} satisfies Record<string, [V3, number, number, number, number]>

export type TissuePoint = keyof typeof tissue

const bump = (x: number, y: number, z: number, c: V3, r: V3) =>
  Math.exp(-(((x - c[0]) / r[0]) ** 2) - ((y - c[1]) / r[1]) ** 2 - ((z - c[2]) / r[2]) ** 2)

/** Straight-line interpolation through [from, to] pairs, extended by the end slopes' offsets. */
function through(pairs: [number, number][], v: number): number {
  if (v <= pairs[0][0]) return pairs[0][1] + v - pairs[0][0]
  for (let i = 1; i < pairs.length; i++) {
    const [a, b] = [pairs[i - 1], pairs[i]]
    if (v <= b[0]) return a[1] + ((b[1] - a[1]) * (v - a[0])) / (b[0] - a[0] || 1)
  }
  const last = pairs[pairs.length - 1]
  return last[1] + v - last[0]
}

/** The same through a curve that does not turn sharply at its points. */
const smoothly = (pairs: [number, number][], v: number) =>
  (through(pairs, v - 5) + 2 * through(pairs, v) + through(pairs, v + 5)) / 4

function boneShapes(s: Shape): Push[] {
  const male = clamp(s.maleness, 0, 1), old = s.ageing
  return [
    // brow ridge and glabella
    [[25, 39, 94], [24, 8, 24], [0, -0.3 * s.browRidge, 1.25 * s.browRidge]],
    [[0, 44, 96], [11, 10, 20], [0, 0, 0.85 * s.browRidge]],
    // eye socket: the skin falls in under the brow, the outer rim stays
    [[29, 27, 90], [15, 8, 22], [0, 0, -0.7 * s.socket]],
    [[30, 7, 89], [15, 8, 20], [0, 0, -s.socket * 0.45]],
    [[50, 21, 74], [8, 17, 16], [0.3 * s.orbitRim, 0, s.orbitRim]],
    // the ball of the nose
    [[7, -11, 111], [6, 8, 10], [0.9, 0, 2.8]],
    // temple, cheekbone and its arch, the hollow below
    [[62, 37, 46], [17, 21, 27], [-s.temple - 1.5 * old, 0, -0.4 * s.temple]],
    [[68, -3, 42], [14, 10, 30], [1.15 * s.cheekbone, 0, 0]],
    [[46, -6, 80], [17, 14, 24], [0.45 * s.cheekbone, 0, 0.65 * s.cheekbone]],
    [[47, -37, 68], [14, 20, 22], [-0.55 * s.buccal, 0, -0.45 * s.buccal]],
    // the fat of the cheek
    [[44, -30, 76], [18, 19, 22], [0.45 * s.cheekFullness, 0, 0.7 * s.cheekFullness]],
    // jaw: the angle flares or not, sits high or low, and the border is crisp or soft
    [[58, -62, 15], [15, 17, 24], [s.jawFlare, -s.jawDrop, 0]],
    [[40, -96, 34], [18, 9, 32], [-1.2 * s.jawCrisp, 1.8 * s.jawCrisp, 0]],
    [[47, -78, 48], [15, 9, 26], [0.6 * s.jawCrisp, 0, 0.3 * s.jawCrisp]],
    // chin: forward or back, square or pointed, cleft
    [[0, -82, 97], [22, 15, 22], [0, 0, s.chinProjection]],
    [[20, -85, 87], [11, 12, 18], [2.6 * s.chinSquare, -0.8 * s.chinSquare, 2.4 * s.chinSquare]],
    [[0, -88, 96], [8, 9, 16], [0, -0.8 * Math.max(0, -s.chinSquare), -0.9 * s.chinSquare]],
    [[0, -82, 100], [2.6, 8, 10], [0, 0, -s.chinCleft]],
    // forehead bosses, the back of the head, the height of the vault
    [[24, 68, 90], [17, 17, 26], [0, 0, s.foreheadRound]],
    [[0, 24, -100], [55, 46, 36], [0, 0, -s.occiput]],
    [[0, 130, -15], [90, 45, 75], [0, 0.8 * s.vault, 0]],
    [[72, 45, -30], [22, 34, 40], [s.parietal, 0, 0]],
    // age: the eye sinks above and bags below, the cheek slides down into a jowl, the throat sags
    [[30, 27, 91], [14, 6, 18], [0, -2 * old, -2.6 * old]],
    [[52, 30, 76], [9, 9, 16], [-2 * old, -3.2 * old, 0]],
    [[29, 6, 91], [13, 4.5, 16], [0, -1.6 * old, 4 * old]],
    [[29, -1, 89], [15, 3.5, 16], [0, 0, -3 * old]],
    [[62, 37, 46], [15, 18, 25], [-2.5 * old, 0, -1 * old]],
    [[40, -86, 66], [16, 16, 24], [2.5 * old, -7 * old, 1.5 * old]],
    [[27, -81, 82], [6, 11, 14], [-2 * old, 0, -3 * old]],
    [[45, -32, 76], [15, 13, 18], [-1.6 * old, -3 * old, -4.5 * old]],
    [[46, -56, 68], [14, 12, 20], [1.5 * old, -5 * old, 1.5 * old]],
    [[0, -108, 50], [18, 16, 24], [0, -9 * old, 4 * old]],
    [[0, -16, 112], [10, 9, 14], [0.8 * old, -2 * old, 0]],
    // men carry a fuller muzzle and a squarer lower face
    [[50, -55, 45], [16, 24, 30], [1.6 * male, 0, 0]],
  ]
}

// Skin folds: from the wing of the nose to past the corner of the mouth, and on from the corner to the chin.
const fold: [V3, V3] = [[21, -17, 98], [35, -55, 87]]
const marionette: [V3, V3] = [[27, -49, 93], [31, -76, 84]]

// A groove along a fold with the fat heaped on its outer side.
function crease([a, b]: [V3, V3], ax: number, y: number, z: number, depth: number) {
  const along = clamp(((ax - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2), 0, 1)
  const dx = ax - a[0] - (b[0] - a[0]) * along, dy = y - a[1] - (b[1] - a[1]) * along
  const across = dx * 0.86 + dy * 0.4
  const near = Math.exp(-(((z - a[2] - (b[2] - a[2]) * along) / 25) ** 2) - (dy / 12) ** 2) * Math.sin(Math.PI * (0.12 + 0.76 * along))
  return near * depth * (Math.exp(-(((across - 3.5) / 3.5) ** 2)) - Math.exp(-((across / 2.4) ** 2)))
}

export function formOf(s: Shape, marks: ReturnType<typeof landmarks>): (p: V3) => V3 {
  const pushes = boneShapes(s)
  const { n, prn, sn, pg, gn, g, sto, sl, en, ex, al, go, zy, ft, top, op } = marks
  const depthChange = (Object.keys(tissue) as TissuePoint[]).map((name): [V3, number] => {
    const [at, female, male] = tissue[name]
    return [at as V3, s[`depth_${name}`] - (female + male) / 2]
  })

  const heights: [number, number][] = [
    [-150, gn[1] - 60.5], [-89.5, gn[1]], [-78, pg[1]], [-64, sl[1]], [-46.5, sto[1]], [-22.6, sn[1]], [-8, prn[1]],
    [18, en[1]], [30, n[1]], [45, g[1]], [92, 92 * (0.5 + top[1] / 262)], [132.5, top[1]],
  ]
  // Depth of the face against the template, then what the midline profile still differs by.
  const deep = (n[2] + 14) / 107
  const depthOf = (z: number) => (z + 14) * deep - 14
  const midline: [number, number][] = (
    [
      [-89.5, 94, gn[2]], [-78, 101, pg[2]], [-64, 99, sl[2]], [-46.5, 104, sto[2]], [-31, 104, sn[2] + 0.4],
      [-22.6, 104.5, sn[2]], [-8, 119.5, prn[2]], [3, 110, marks.lowerBridge[2]], [17, 101, marks.upperBridge[2]],
      [30, 93, n[2]], [45, 96.5, g[2]], [92, 78, g[2] - 18 - s.foreheadSlope * 1.3],
    ] as [number, number, number][]
  ).map(([y, z, goal]) => [y, goal - depthOf(z)])

  // Widths change place by place: [template height, [template x, person x] pairs].
  const side = s.headBreadth / 153
  const widths: [number, [number, number][]][] = [
    [-89.5, [[0, 0], [22, s.chinWidth * 0.52], [58, go[0]]]],
    [-62, [[0, 0], [23, 23 * (s.chinWidth / 42)], [60, go[0]]]],
    [-46, [[0, 0], [26, s.mouthWidth / 2], [61, (go[0] + zy[0]) * 0.47]]],
    [-15, [[0, 0], [18.5, al[0]], [68, zy[0] * 0.945]]],
    [-2, [[0, 0], [20, al[0] + 2], [72, zy[0]]]],
    [18, [[0, 0], [16.4, en[0]], [44.4, ex[0]], [71, zy[0] * 0.98]]],
    [45, [[0, 0], [31, ex[0] * 0.7], [59.5, ft[0]], [72, 72 * side]]],
    [100, [[0, 0], [62, 62 * side]]],
  ]
  const widthAt = (x: number, y: number) => {
    let i = 1
    while (i < widths.length - 1 && widths[i][0] < y) i++
    const [a, b] = [widths[i - 1], widths[i]]
    const t = smoothstep(a[0], b[0], y)
    return through(a[1], x) * (1 - t) + through(b[1], x) * t
  }

  return (p) => {
    let [x, y, z] = p
    const ax = Math.abs(x), sign = clamp(x / 4, -1, 1)

    // bone
    for (const [centre, radius, move] of pushes) {
      const w = bump(ax, p[1], p[2], centre, radius)
      x += move[0] * w * sign
      y += move[1] * w
      z += move[2] * w
    }
    // forehead slope tips the whole upper face back
    z -= s.foreheadSlope * 1.1 * smoothstep(48, 105, p[1]) * smoothstep(20, 70, p[2])
    z += crease(fold, ax, p[1], p[2], s.nasolabial) + crease(marionette, ax, p[1], p[2], 4 * s.ageing)

    // soft tissue over the bone
    let sum = 0.25, change = 0
    for (const [at, delta] of depthChange) {
      const w = bump(ax, p[1], p[2], at, [20, 18, 24])
      sum += w
      change += w * delta
    }
    change /= sum
    const out = Math.hypot(x, z + 10) || 1
    const vault = 1 - smoothstep(60, 95, p[1])
    x += (x / out) * change * vault
    z += ((z + 10) / out) * change * vault

    // proportions
    const front = smoothstep(-5, 45, p[2])
    const wide = widthAt(Math.abs(x), p[1]) * Math.sign(x)
    x = wide * front + x * side * (1 - front)
    // nose tip and wings have widths of their own
    const tip = bump(ax, p[1], p[2], [0, -9, 116], [14, 9, 14])
    x *= 1 + (s.tipWidth / 15 - 1) * tip * 0.5
    const bridge = bump(ax, p[1], p[2], [7, 8, 101], [9, 15, 14])
    x *= 1 + (s.bridgeWidth / 15 - 1) * bridge * 0.8
    const wing = bump(ax, p[1], p[2], [16, -17, 101], [8, 8, 12])
    x += s.alarFlare * wing * sign
    y += s.wingHeight * wing

    const ahead = smoothstep(-10, 30, p[2])
    // The nose and forehead differ from the template in a narrow strip; the whole muzzle moves as one,
    // or its sides stand out round the lips like a moustache.
    const strip = Math.exp(-((ax / (19 + 14 * smoothstep(20, 50, p[1]))) ** 2)), muzzle = Math.exp(-((ax / 46) ** 4))
    const mouth = smoothstep(-21, -33, p[1]) * smoothstep(-102, -76, p[1])
    const onProfile = strip * (1 - mouth) + muzzle * mouth
    const back = (z + 14) * (-(op[2] + 14) / 89) - 14
    z = depthOf(z) * ahead + back * (1 - ahead) + smoothly(midline, p[1]) * onProfile * smoothstep(20, 70, p[2])
    y = smoothly(heights, y)
    return [x, y, z]
  }
}
