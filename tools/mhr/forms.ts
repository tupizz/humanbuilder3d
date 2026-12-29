/**
 * Shapes of our own on top of the learned ones, for what the model's average body has in another place than the people of
 * the survey. Smooth, mirrored and zero at the neck, the hands and below the knee. Metres on the average body.
 */
import type { V3 } from './algebra.ts'

export const FORMS = ['seat', 'waist', 'ribs', 'belly', 'bust', 'arm', 'shoulder', 'flank', 'hip', 'back', 'square', 'droop', 'knee', 'thigh', 'hand', 'handTaper', 'handHeel', 'knuckles', 'flesh', 'relief', 'throat', 'muscle', 'chest', 'cut', 'hang', 'bow', 'calfUp', 'calfBack', 'thighFront', 'kneeFore', 'soft', 'years', 'fall'] as const
export type Form = (typeof FORMS)[number]
/** How much of each is already in the average body; its number says how much more or less a person has. */
const TYPICAL: Partial<Record<Form, number>> = { seat: 0.82, waist: 1, knee: 1 }

/** a smooth line through given places, level at both ends and flat beyond them */
export const line = (...knots: [at: number, value: number][]) => (v: number) => {
  if (v <= knots[0][0]) return knots[0][1]
  const i = knots.findIndex(([at]) => at >= v)
  if (i < 0) return knots.at(-1)![1]
  const slope = (k: number) => {
    if (k === 0 || k === knots.length - 1) return 0
    const [a, b, c] = [knots[k - 1], knots[k], knots[k + 1]], left = (b[1] - a[1]) / (b[0] - a[0]), right = (c[1] - b[1]) / (c[0] - b[0])
    return left * right <= 0 ? 0 : (2 * left * right) / (left + right)
  }
  const [a, b] = [knots[i - 1], knots[i]], w = b[0] - a[0], t = (v - a[0]) / w, u = 1 - t
  return a[1] * u * u * (1 + 2 * t) + b[1] * t * t * (3 - 2 * t) + w * t * u * (slope(i - 1) * u - slope(i) * t)
}

/** `share` is how much of a vertex hangs on the joints with these names. */
export function forms(average: Float32Array, at: (joint: string) => V3, share: (names: RegExp) => Float32Array): { average: Float32Array; columns: Float32Array[] } {
  const n = average.length / 3, hip = at('l_upleg')[1], shoulder = at('l_uparm'), elbow = at('l_lowarm')
  const arm = share(/uparm|lowarm|wrist|thumb|index|middle|ring|pinky/), limb = share(/uparm|lowarm/)
  const made = Object.fromEntries(FORMS.map((name) => [name, new Float32Array(n * 3)])) as Record<Form, Float32Array>

  // everything below speaks of heights over the hip joint
  /** 1 on the back, 0 on the front, by the way round the trunk */
  const behind = (x: number, z: number) => line([-0.4, 0], [0.55, 1])(-(z - 0.012) / Math.hypot(x * 0.8, z - 0.012, 0.02))
  /** how far down the skin slides: the fullest point of the seat to where people have it, with a tight turn under it */
  const seat = line([-0.3, 0], [-0.17, 0.018], [-0.09, 0.041], [-0.02, 0.06], [0.04, 0.07], [0.075, 0.049], [0.103, 0.026], [0.16, 0.014], [0.3, 0])
  /** the same for front and sides: the waist lies between ribs and hip bone and the belly is fullest at the navel */
  const waist = line([-0.15, 0], [0.03, 0.018], [0.103, 0.026], [0.15, 0.033], [0.2, 0.044], [0.26, 0.046], [0.32, 0.018], [0.36, 0])
  for (let v = 0; v < n; v++) {
    const x = average[v * 3], y = average[v * 3 + 1] - hip, z = average[v * 3 + 2], back = behind(x, z), trunk = 1 - arm[v]
    made.seat[v * 3 + 1] = -seat(y) * back * trunk
    made.waist[v * 3 + 1] = -waist(y) * (1 - back) * trunk
  }
  /** what the slide leaves too full between the small of the back and the seat, or too hollow under it */
  const slope = line([-0.32, 0], [-0.16, -0.005], [-0.1, -0.009], [-0.06, -0.006], [-0.015, 0.002], [0.035, 0.003], [0.075, 0.013], [0.13, 0.013], [0.2, 0])
  const saddle = line([-0.24, 0], [-0.12, 0.005], [-0.08, 0.005], [-0.03, 0])
  /** the soft ground between the belly and the legs, where the model steps back */
  const pubis = line([-0.12, 0], [-0.03, 0.006], [0.015, 0.011], [0.05, 0.009], [0.08, 0.005], [0.12, 0])
  /** two halves, each with its own round, and a cleft that cloth bridges */
  const halves = (x: number, y: number) => 0.011 * Math.exp(-((x / 0.017) ** 2)) * line([-0.075, 0], [-0.03, 1], [0.02, 1], [0.1, 0])(y) - 0.005 * Math.exp(-(((Math.abs(x) - 0.075) / 0.035) ** 2) - ((y + 0.03) / 0.045) ** 2)
  const typical = average.slice()
  for (const [name, much] of Object.entries(TYPICAL)) made[name as Form].forEach((d, i) => (typical[i] += much * d))

  for (let v = 0; v < n; v++) {
    const y = typical[v * 3 + 1] - hip, back = behind(typical[v * 3], typical[v * 3 + 2])
    // the slide would leave the outside of the thigh wider than the hip
    typical[v * 3] -= Math.sign(typical[v * 3]) * saddle(y) * line([0.1, 0], [0.16, 1])(Math.abs(typical[v * 3])) * (1 - arm[v])
    typical[v * 3 + 2] += ((slope(y) + halves(typical[v * 3], y)) * back + pubis(y) * (1 - back) * line([0, 1], [0.1, 0])(Math.abs(typical[v * 3])) * line([0.04, 0], [0.09, 1])(typical[v * 3 + 2])) * (1 - arm[v])
  }

  // the knee from the side: a cap in front with the muscle over it and the knob of the shin under it, a hollow behind
  const knee = at('l_lowleg'), cap = line([-0.1, 0], [-0.065, 0.003], [-0.035, 0.001], [0.012, 0.0075], [0.05, 0.003], [0.11, 0.006], [0.2, 0]), hollow = line([-0.09, 0], [0.0, 0.007], [0.05, 0.004], [0.11, 0])
  for (let v = 0; v < n; v++) {
    const across = Math.abs(typical[v * 3]) - knee[0], y = typical[v * 3 + 1] - knee[1], deep = typical[v * 3 + 2] - knee[2]
    if (Math.abs(across) < 0.12) made.knee[v * 3 + 2] = (deep > 0 ? cap(y) * line([0.005, 0], [0.035, 1])(deep) * line([0.012, 1], [0.05, 0])(Math.abs(across)) : hollow(y) * line([0.01, 0], [0.035, 1])(-deep) * line([0.015, 1], [0.055, 0])(Math.abs(across))) * (1 - arm[v])
    typical[v * 3 + 2] += made.knee[v * 3 + 2]
    // the inner side of the thigh, which lies against the other one in heavier people
    // above the fork the skin of the two sides is one, and what lies near the middle stays there
    const free = Math.max(line([-0.13, 1], [-0.09, 0])(typical[v * 3 + 1] - hip), line([0.004, 0], [0.035, 1])(Math.abs(typical[v * 3])))
    made.thigh[v * 3] = -free * Math.sign(typical[v * 3]) * line([-0.36, 0], [-0.24, 1], [-0.08, 1], [-0.03, 0])(typical[v * 3 + 1] - hip) * line([0.3, 0], [0.9, 1])(1 - Math.abs(typical[v * 3]) / knee[0]) * (1 - arm[v])
    // where they meet under the seat the skin comes back with them, so no pit is left
    made.thigh[v * 3 + 2] = -0.4 * line([-0.18, 0], [-0.1, 1], [-0.06, 1], [-0.02, 0])(typical[v * 3 + 1] - hip) * line([0.012, 1], [0.05, 0])(Math.abs(typical[v * 3])) * behind(typical[v * 3], typical[v * 3 + 2]) * (1 - arm[v])
  }

  const axis = [0, 1, 2].map((k) => elbow[k] - shoulder[k]), long = Math.hypot(...axis)
  for (let v = 0; v < n; v++) {
    const x = typical[v * 3], wide = Math.abs(x), y = typical[v * 3 + 1] - hip, z = typical[v * 3 + 2], trunk = 1 - arm[v], front = (1 - behind(x, z)) * line([-0.05, 0], [0.06, 1])(z)
    made.ribs[v * 3 + 2] = line([0.1, 0], [0.22, 1], [0.35, 0])(y) * front * trunk * line([0.05, 1], [0.17, 0])(wide)
    made.belly[v * 3 + 2] = line([-0.1, 0], [0.07, 1], [0.15, 1], [0.31, 0])(y) * front * trunk * line([0.05, 1], [0.17, 0])(wide)
    made.back[v * 3 + 2] = line([0.03, 0], [0.14, 1], [0.21, 1], [0.36, 0])(y) * behind(x, z) * trunk
    // the cut through a real waist is squarer than an ellipse: its four corners stand out, breadth and depth stay
    const reach = Math.hypot(x / 1.45, z - 0.03) || 1, sx = x / 1.45 / reach, sz = (z - 0.03) / reach, corner = line([-0.02, 0], [0.11, 1], [0.19, 1], [0.33, 0])(y) * (2 * sx * sz) ** 2 * trunk
    made.square[v * 3] = sx * corner
    made.square[v * 3 + 2] = sz * corner
    made.flank[v * 3] = Math.sign(x) * line([0.09, 0], [0.2, 1], [0.3, 1], [0.42, 0])(y) * line([0.04, 0], [0.13, 1])(wide) * trunk
    made.hip[v * 3] = Math.sign(x) * line([-0.22, 0], [-0.08, 0.8], [0, 1], [0.07, 1], [0.15, 0.4], [0.23, 0])(y) * line([0.05, 0], [0.15, 1])(wide) * trunk
    // two mounds with a flat breastbone between them, fullest low and outside the middle
    const mound = Math.exp(-(((wide - 0.082) / 0.045) ** 2) - ((y - 0.345) / (y > 0.345 ? 0.06 : 0.036)) ** 2)
    const bone = Math.exp(-((x / 0.026) ** 2) - ((y - 0.345) / 0.05) ** 2)
    made.bust[v * 3 + 2] = (mound - 0.45 * bone) * front * trunk
    made.droop[v * 3 + 1] = -Math.exp(-(((wide - 0.08) / 0.06) ** 2) - ((y - 0.345) / 0.06) ** 2) * front * trunk
    made.bust[v * 3] = Math.sign(x) * 0.25 * mound * front * trunk
    // round the bone of the upper arm
    const side = Math.sign(x), q = [average[v * 3] * side - shoulder[0], average[v * 3 + 1] - shoulder[1], average[v * 3 + 2] - shoulder[2]]
    const s = q.reduce((sum, d, k) => sum + d * axis[k], 0) / long ** 2, off = q.map((d, k) => d - s * axis[k]), far = Math.hypot(...off)
    const round = line([0.1, 0], [0.45, 1], [0.7, 1], [1.05, 0])(s) * limb[v], over = line([-0.25, 0], [0.12, 1], [0.3, 1], [0.6, 0])(s) * line([0, 0], [0.05, 1])(off[1] + off[0]) * Math.min(1, limb[v] * 1.5)
    for (let k = 0; k < 3; k++) {
      made.arm[v * 3 + k] = (off[k] / (far || 1)) * round * (k ? 1 : side)
      made.shoulder[v * 3 + k] = (off[k] / (far || 1)) * over * (k ? 1 : side)
    }
  }
  return { average: typical, columns: FORMS.map((name) => made[name]) }
}

/** The people were scanned in underwear, whose band prints a crease under the belly. Rubs it out. */
export function iron(rows: Float32Array[], average: Float32Array, hip: number, arm: Float32Array, triangles: ArrayLike<number>): Float32Array {
  const n = average.length / 3, near = Array.from({ length: n }, () => new Set<number>()), much = new Float32Array(n)
  for (let i = 0; i < triangles.length; i++) {
    const a = triangles[i], b = triangles[i % 3 === 2 ? i - 2 : i + 1]
    near[a].add(b), near[b].add(a)
  }
  const height = line([-0.04, 0], [0.05, 1], [0.15, 1], [0.22, 0])
  for (let v = 0; v < n; v++) much[v] = height(average[v * 3 + 1] - hip) * line([-0.09, 0], [-0.01, 1])(average[v * 3 + 2]) * (1 - arm[v])
  const band = Array.from(much.keys()).filter((v) => much[v] > 0)
  for (const row of rows) for (let round = 0; round < 24; round++) for (const k of [0, 1, 2]) {
    if (k < 2 && row === rows[0]) continue // the average keeps its breadth, and its hems straight
    const hold = (v: number) => (k ? much[v] : much[v] * line([0.03, 0], [0.075, 1])(average[v * 3 + 1] - hip))
    const next = band.map((v) => {
      let sum = 0
      for (const u of near[v]) sum += row[u * 3 + k]
      return sum / near[v].size
    })
    band.forEach((v, i) => (row[v * 3 + k] += 0.5 * hold(v) * (next[i] - row[v * 3 + k])))
  }
  return much
}
