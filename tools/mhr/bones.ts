/** Where bone and cord lie under thin skin: elbow, wrist, ankle and throat, and the forearm that is no tube. Drawn by eye from surface anatomy, metres. */
import { vertexNormals } from '../../src/person/part.ts'
import { add, cross, dot, sub, unit, type V3 } from './algebra.ts'
import { line } from './forms.ts'

const times = (v: V3, s: number): V3 => [v[0] * s, v[1] * s, v[2] * s]
const bell = (v: number, wide: number) => Math.exp(-((v / wide) ** 2))

export function bones(skin: Float32Array, triangles: Uint32Array, at: (joint: string) => V3, share: (names: RegExp) => Float32Array, notch: number) {
  const n = skin.length, normals = vertexNormals(skin, triangles), p = (v: number): V3 => [skin[v * 3], skin[v * 3 + 1], skin[v * 3 + 2]]
  const relief = new Float32Array(n), throat = new Float32Array(n), forearm = new Float32Array(n)
  const out = (row: Float32Array, v: number, h: number) => [0, 1, 2].forEach((k) => (row[v * 3 + k] += normals[v * 3 + k] * h))
  for (const side of ['l', 'r']) {
    const s = side === 'l' ? 1 : -1, [shoulder, elbow, wrist] = ['uparm', 'lowarm', 'wrist'].map((j) => at(`${side}_${j}`))
    const upper = unit(sub(elbow, shoulder)), fore = unit(sub(wrist, elbow)), long = Math.hypot(...sub(wrist, elbow)), behind = unit(sub(upper, fore)), hinge = unit(cross(upper, fore))
    // the hand hangs with its back outward; the thumb side looks ahead
    const thumb = unit(sub(at(`${side}_index1`), at(`${side}_pinky1`))), palm = unit(sub(at(`${side}_middle1`), wrist)), square = unit(cross(palm, thumb)), back = square[0] * s > 0 ? square : times(square, -1), ahead = unit(sub(thumb, times(fore, dot(thumb, fore)))), outward = unit(sub(back, add(times(fore, dot(back, fore)), times(ahead, dot(back, ahead)))))
    const arm = share(new RegExp(`^${side}_(uparm|lowarm|wrist)`))
    for (let v = 0; v < n / 3; v++) {
      if (!arm[v]) continue
      const q = sub(p(v), elbow), a = dot(q, fore), b = dot(q, behind), c = dot(q, hinge), rear = line([0, 0], [0.02, 1])(b)
      const point = 0.0062 * bell(a + 0.002, 0.013) * bell(c, 0.0125), hollow = 0.0022 * bell(a + 0.004, 0.016) * (bell(c - 0.021, 0.009) + bell(c + 0.021, 0.009)), knobs = 0.0032 * bell(a + 0.012, 0.014) * line([0.018, 0], [0.034, 1])(Math.abs(c)) * line([-0.03, 0], [0, 1])(b)
      out(relief, v, arm[v] * (rear * (point - hollow) + knobs))
      const w = sub(p(v), wrist), t = 1 + dot(w, fore) / long, e = dot(w, ahead), o = dot(w, outward), r = Math.hypot(e, o) || 1
      if (t < 0.02 || t > 1.12) continue
      // the head of the ulna on the back towards the little finger, the end of the radius beside the thumb
      out(relief, v, arm[v] * (0.0035 * bell((t - 0.95) * long, 0.011) * bell(e + 0.019, 0.011) * line([0, 0], [0.01, 1])(o) + 0.0014 * bell((t - 0.97) * long, 0.012) * line([0.012, 0], [0.026, 1])(e)))
      // the belly of the muscle lies on both sides under the elbow, bone and cords go flat into the wrist
      const belly = line([0.02, 0], [0.24, 1], [0.42, 0.55], [0.68, -0.15], [0.9, 0])(t), flat = line([0.45, 0], [0.85, 1], [1.02, 0.5], [1.1, 0])(t)
      for (let k = 0; k < 3; k++) forearm[v * 3 + k] += arm[v] * (ahead[k] * (e / r) * (0.0045 * belly + 0.002 * flat) + outward[k] * (o / r) * (-0.004 * belly - 0.0035 * flat))
    }

    const ankle = at(`${side}_foot`), leg = share(new RegExp(`^${side}_(lowleg|foot|talocrural|subtalar)`))
    for (let v = 0; v < n / 3; v++) {
      if (!leg[v]) continue
      const q = sub(p(v), ankle), x = q[0] * s
      if (q[1] > 0.16) continue
      const outer = line([0.008, 0], [0.02, 1])(x), inner = line([0.008, 0], [0.02, 1])(-x)
      // both stand a centimetre higher than the bones do, over the collar of the shoe
      const knob = 0.007 * (inner * bell(q[1] - 0.026, 0.0135) * bell(q[2] - 0.006, 0.0135) + outer * bell(q[1] - 0.018, 0.0145) * bell(q[2] + 0.007, 0.0125))
      // hollows between the knobs and the cord of the heel, which narrows above it
      const cord = line([-0.005, 0], [0.035, 1], [0.08, 0.7], [0.14, 0])(q[1]), sides = Math.max(outer, inner) * bell(q[2] + 0.028, 0.013)
      out(relief, v, leg[v] * (knob - 0.005 * cord * sides))
    }
  }

  const pit = p(notch), body = share(/spine3|c_neck|clavicle|neck_twist/)
  for (let v = 0; v < n / 3; v++) {
    if (!body[v]) continue
    const [x, y, z] = sub(p(v), pit), wide = Math.abs(x)
    if (z < -0.09 || y > 0.045 || y < -0.05) continue
    // the face joins a little higher, so nothing of this may reach there
    const low = line([0.02, 1], [0.04, 0])(y), up = Math.max(0, y)
    const hole = -0.0065 * bell(x, 0.0105) * bell(y - 0.002, 0.012), cord = 0.0052 * bell(wide - 0.0165 - up * 0.42, 0.0058) * line([-0.012, 0], [0.004, 1])(y), collar = 0.0042 * bell(y + 0.012 - 0.1 * Math.max(0, wide - 0.02), 0.0075) * line([0.012, 0], [0.026, 1], [0.09, 1], [0.13, 0])(wide)
    // the hollow over the collarbone, beside the cord
    const over = -0.0045 * bell(y - 0.012 - 0.1 * wide, 0.011) * line([0.03, 0], [0.05, 1], [0.075, 1], [0.1, 0])(wide)
    out(throat, v, body[v] * low * (hole + cord + collar + over))
  }
  return { relief, throat, forearm }
}
