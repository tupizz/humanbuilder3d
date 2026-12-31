/** Pattern coordinates in metres of cloth, before a single joint turns. Sleeves have their own lengthwise grain. */
import type { Vec3 } from '../person/vec.ts'
import { at, smooth, type Garment } from './drape.ts'

/** A horizontal course travels over the shoulder even where height hardly
 * changes. Unfold front and back towards the shoulder joint at the ridge. */
export function shoulderCourse(y: number, z: number, shoulder: Vec3) {
  const turn = smooth(shoulder[1] - 0.085, shoulder[1] + 0.045, y)
  return y + turn * 0.82 * Math.max(0, 0.104 - Math.abs(z - shoulder[2]))
}

export function grainOf(g: Garment, rest: Vec3[], full: boolean, legs: boolean) {
  const hip = rest[at('thigh_l')], knee = rest[at('calf_l')], ankle = rest[at('foot_l')]
  const shoulder = rest[at('upperarm_l')], elbow = rest[at('lowerarm_l')], wrist = rest[at('hand_l')]
  const along = (from: Vec3, to: Vec3) => {
    const d = to.map((x, i) => x - from[i]), length = Math.hypot(...d)
    return (x: number, y: number, z: number) => ((x - from[0]) * d[0] + (y - from[1]) * d[1] + (z - from[2]) * d[2]) / length
  }
  const upper = along(shoulder, elbow), lower = along(elbow, wrist)
  const lowerLength = lower(...wrist), span = upper(...elbow), out = new Float32Array(g.positions.length / 3 * 4)
  for (let v = 0; v < g.positions.length / 3; v++) {
    const i = 3 * v, x = Math.abs(g.positions[i]), y = g.positions[i + 1], z = g.positions[i + 2]
    // Interpolate offsets, never angles. A triangle crossing the inseam
    // must not contain an entire turn of the pattern.
    if (legs) {
      const a = y > knee[1] ? hip : knee, b = y > knee[1] ? knee : ankle
      const t = Math.min(1, Math.max(0, (y - a[1]) / (b[1] - a[1])))
      out[v * 4] = x - (a[0] + t * (b[0] - a[0]))
      out[v * 4 + 1] = z - (a[2] + t * (b[2] - a[2]))
      continue
    }
    const t = upper(x, y, z), away = lower(x, y, z), blend = smooth(-0.054, 0.054, (t - span + away) / 2)
    const length = t * (1 - blend) + (span + away) * blend
    // Both sets of coordinates reach the seam independently. Mixing their phases first draws a fan in the armpit.
    const arm = g.arm[v] ?? +(full && x > elbow[0])
    out[v * 4] = shoulder[1] - length
    const fore = away / lowerLength
    const axisZ = (1 - blend) * (shoulder[2] + (elbow[2] - shoulder[2]) * t / span) + blend * (elbow[2] + fore * (wrist[2] - elbow[2]))
    out[v * 4 + 1] = z - axisZ
    out[v * 4 + 2] = arm
    const upperCross = ((y - shoulder[1]) * (elbow[0] - shoulder[0]) - (x - shoulder[0]) * (elbow[1] - shoulder[1])) / span
    const lowerCross = ((y - wrist[1]) * (wrist[0] - elbow[0]) - (x - wrist[0]) * (wrist[1] - elbow[1])) / lowerLength
    out[v * 4 + 3] = arm > 0.05 ? (1 - blend) * upperCross + blend * lowerCross - 1 : +(full && !!g.band[v])
  }
  return out
}

/** Linear interpolation changes the slope of a stripe at each triangle edge.
 * Fit one tangent plane per vertex to the lengthwise coordinate of the worn panel.
 * The shader blends these planes with the exact values at the stitches. */
export function grainPlanes(rest: Float32Array, grain: Float32Array) {
  const n = rest.length / 3, values = new Float32Array(n), planes = new Float32Array(n * 4)
  for (let v = 0; v < n; v++) values[v] = grain[4 * v + 2] > 0.5 ? grain[4 * v] : rest[3 * v + 1]
  const fit = (posed: Float32Array, faces: Uint32Array) => {
    planes.fill(0)
    for (let t = 0; t < faces.length; t += 3) {
      const a = faces[t], b = faces[t + 1], c = faces[t + 2]
      if ((grain[4 * a + 2] > 0.5) !== (grain[4 * b + 2] > 0.5) || (grain[4 * a + 2] > 0.5) !== (grain[4 * c + 2] > 0.5)) continue
      const x = posed[3 * b] - posed[3 * a], y = posed[3 * b + 1] - posed[3 * a + 1], z = posed[3 * b + 2] - posed[3 * a + 2]
      const u = posed[3 * c] - posed[3 * a], v = posed[3 * c + 1] - posed[3 * a + 1], w = posed[3 * c + 2] - posed[3 * a + 2]
      const ab = x * x + y * y + z * z, ac = u * u + v * v + w * w, dot = x * u + y * v + z * w
      const area = Math.sqrt(Math.max(0, ab * ac - dot * dot))
      if (area < 1e-9) continue
      const db = values[b] - values[a], dc = values[c] - values[a]
      const r = (ac * db - dot * dc) / area, s = (ab * dc - dot * db) / area
      for (let i = t; i < t + 3; i++) {
        const k = 4 * faces[i]
        planes[k] += x * r + u * s
        planes[k + 1] += y * r + v * s
        planes[k + 2] += z * r + w * s
        planes[k + 3] += area
      }
    }
    for (let i = 0; i < n; i++) {
      const k = 4 * i, total = planes[k + 3] || 1
      let base = values[i]
      for (let c = 0; c < 3; c++) base -= posed[3 * i + c] * (planes[k + c] /= total)
      planes[k + 3] = base
    }
  }
  return { planes, fit }
}
