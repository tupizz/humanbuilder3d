/** Where the years show on a body of the same size: `years` is what sinks and spreads, `fall` what hangs lower. Places and depths are drawn by eye, metres at about 85. */
import { vertexNormals } from '../../src/person/part.ts'
import { cross, dot, sub, unit, type V3 } from './algebra.ts'
import { line } from './forms.ts'

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const bell = (v: number, wide: number) => Math.exp(-((v / wide) ** 2))

export function aged(skin: Float32Array, triangles: Uint32Array, at: (joint: string) => V3, share: (names: RegExp) => Float32Array) {
  const n = skin.length, years = new Float32Array(n), fall = new Float32Array(n), normals = vertexNormals(skin, triangles), hip = at('l_upleg')[1], anyArm = share(/uparm|lowarm|wrist|thumb|index|middle|ring|pinky/)
  const out = (v: number, h: number) => [0, 1, 2].forEach((k) => (years[v * 3 + k] += normals[v * 3 + k] * h))
  const knee = at('l_lowleg'), thigh = hip - knee[1], shin = knee[1] - at('l_foot')[1]
  for (let v = 0; v < n / 3; v++) {
    const x = skin[v * 3], y = skin[v * 3 + 1] - hip, z = skin[v * 3 + 2], wide = Math.abs(x), trunk = 1 - anyArm[v]
    if (trunk <= 0) continue
    const front = line([0.02, 0], [0.08, 1])(z), rear = line([-0.25, 0], [0.8, 1])(-z / Math.hypot(x * 0.7, z, 0.02)) * line([-0.07, 1], [0, 0])(z), beside = line([0.08, 0], [0.14, 1])(wide)
    // the belly comes forward and to the sides, and steps back under itself
    years[v * 3 + 2] += trunk * front * line([0.06, 1], [0.15, 0])(wide) * (0.012 * line([0.01, 0], [0.09, 1], [0.21, 1], [0.33, 0])(y) - 0.009 * line([-0.07, 0], [-0.015, 1], [0.025, 0])(y))
    years[v * 3] += Math.sign(x) * trunk * beside * (0.008 * line([0.1, 0], [0.19, 1], [0.24, 1], [0.34, 0])(y) + 0.006 * line([-0.14, 0], [-0.02, 1], [0.05, 1], [0.18, 0])(y))
    // the seat loses its round, and the small of the back stays where it was when the pelvis tips under it
    years[v * 3 + 2] += trunk * rear * line([-0.13, 0], [-0.1, 0.002], [-0.03, 0.02], [0.02, 0.022], [0.1, 0.03], [0.17, 0.03], [0.36, 0])(y) * mix(line([0, 0.6], [0.05, 1])(wide), 1, line([0, 0], [0.08, 1])(y))
    // over the breastbone the lower edge of the chest runs out
    years[v * 3 + 2] += trunk * front * 0.005 * bell(x, 0.05) * bell(y - 0.32, 0.03)
    // above the fork the skin of both sides is one
    const free = line([0.012, 0], [0.05, 1])(wide), up = (y + thigh) / thigh, ahead = (z - knee[2]) / (Math.hypot(wide - knee[0], z - knee[2]) || 1)
    if (y < 0) out(v, trunk * free * (up > 0 ? -line([0.05, 0], [0.4, 1], [0.6, 1], [0.84, 0])(up) * (0.007 * line([-0.2, 0], [0.7, 1])(ahead) + 0.009 * line([-0.2, 0], [0.7, 1])(-ahead)) : 0) - trunk * 0.008 * line([0.02, 0], [0.25, 1], [0.45, 0.6], [0.7, 0])((-y - thigh) / shin) * line([-0.1, 0], [0.7, 1])(-ahead))
    // the breast empties at the top and rounds out below; over the bone it stays
    const breast = trunk * front * line([0.012, 0], [0.05, 1], [0.12, 1], [0.165, 0])(wide)
    fall[v * 3 + 2] += breast * (0.011 * bell(y - 0.3, 0.035) - 0.012 * bell(y - 0.41, 0.045))
    fall[v * 3 + 1] -= breast * 0.012 * bell(y - 0.335, 0.05)
  }
  for (const side of ['l', 'r']) {
    const s = side === 'l' ? 1 : -1, [shoulder, elbow] = ['uparm', 'lowarm'].map((j) => at(`${side}_${j}`)), upper = unit(sub(elbow, shoulder)), long = Math.hypot(...sub(elbow, shoulder)), arm = share(new RegExp(`^${side}_(uparm|lowarm|clavicle)`))
    // towards the ribs, which is down when the arm is lifted
    const front: V3 = [0, 0, 1], inner = unit(cross(front, upper)).map((d) => d * -s) as V3
    for (let v = 0; v < n / 3; v++) {
      if (!arm[v]) continue
      const q = sub([skin[v * 3], skin[v * 3 + 1], skin[v * 3 + 2]], shoulder), t = dot(q, upper) / long, off = [0, 1, 2].map((k) => q[k] - t * long * upper[k]) as V3, far = Math.hypot(...off) || 1, under = dot(off, inner) / far
      const held = Math.min(1, arm[v] * 1.3)
      out(v, -held * 0.007 * line([-0.3, 0], [0.02, 0.8], [0.2, 1], [0.4, 0.35], [0.56, 0])(t) * line([0.05, 0], [0.7, 1])(-under))
      const h = held * 0.012 * line([0.18, 0], [0.45, 1], [0.7, 0.9], [0.95, 0])(t) * line([-0.1, 0], [0.8, 1])(under)
      for (let k = 0; k < 3; k++) fall[v * 3 + k] += inner[k] * h
    }
  }
  return { years, fall }
}
