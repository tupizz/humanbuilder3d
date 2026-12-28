/** Where training shows: the bulk of the muscles, the plate of the chest, and the furrows between them that thin skin lets through. Drawn by eye from surface anatomy, metres. */
import { vertexNormals } from '../../src/person/part.ts'
import { cross, dot, sub, unit, type V3 } from './algebra.ts'
import { line } from './forms.ts'

const times = (v: V3, s: number): V3 => [v[0] * s, v[1] * s, v[2] * s]
const bell = (v: number, wide: number) => Math.exp(-((v / wide) ** 2))

export function muscles(skin: Float32Array, triangles: Uint32Array, at: (joint: string) => V3, share: (names: RegExp) => Float32Array) {
  const n = skin.length, count = n / 3, normals = vertexNormals(skin, triangles), p = (v: number): V3 => [skin[v * 3], skin[v * 3 + 1], skin[v * 3 + 2]]
  const bulk = new Float32Array(n), chest = new Float32Array(n), cut = new Float32Array(n), soft = new Float32Array(n)
  const out = (row: Float32Array, v: number, h: number) => [0, 1, 2].forEach((k) => (row[v * 3 + k] += normals[v * 3 + k] * h))
  const hip = at('l_upleg')[1], anyArm = share(/uparm|lowarm|wrist|thumb|index|middle|ring|pinky/)

  for (const side of ['l', 'r']) {
    const s = side === 'l' ? 1 : -1, [shoulder, elbow, wrist] = ['uparm', 'lowarm', 'wrist'].map((j) => at(`${side}_${j}`))
    const upper = unit(sub(elbow, shoulder)), fore = unit(sub(wrist, elbow)), long = Math.hypot(...sub(elbow, shoulder)), reach = Math.hypot(...sub(wrist, elbow))
    // the elbow is a little bent, and bends towards the biceps
    const front = unit(sub(fore, times(upper, dot(fore, upper)))), across = unit(cross(upper, front)), outer = across[0] * s + across[1] > 0 ? across : times(across, -1)
    const arm = share(new RegExp(`^${side}_(uparm|lowarm|clavicle)`)), below = share(new RegExp(`^${side}_lowarm`))
    for (let v = 0; v < count; v++) {
      if (!arm[v]) continue
      const q = sub(p(v), shoulder), t = dot(q, upper) / long, f = dot(q, front), o = dot(q, outer), r = Math.hypot(f, o) || 1, ahead = f / r, aside = o / r, held = Math.min(1, arm[v] * 1.3)
      if (t < -0.35 || t > 1.05) continue
      // the cap of the shoulder runs to a point halfway down the outside of the arm
      const cap = line([-0.3, 0], [0.02, 0.8], [0.2, 1], [0.4, 0.35], [0.56, 0])(t) * line([Math.min(0.75, -0.05 + Math.max(0, t) * 2), 0], [Math.min(0.98, 0.5 + Math.max(0, t) * 1.3), 1])(aside)
      // the ball at the end of the shoulder goes, in front and behind more than outside; the tip of the bone above it stays
      out(soft, v, held * (-0.012 * line([-0.1, 0], [0.16, 1], [0.34, 0.45], [0.5, 0])(t) * (0.5 + 0.5 * Math.abs(ahead)) * line([0, 0], [0.45, 1])(aside)))
      const biceps = line([0.3, 0], [0.62, 1], [0.92, 0])(t) * line([0.1, 0], [0.8, 1])(ahead), triceps = line([0.24, 0], [0.46, 1], [0.68, 0.6], [0.9, 0])(t) * line([0.1, 0], [0.75, 1])(-ahead)
      out(bulk, v, held * (0.012 * cap + 0.0115 * biceps + 0.0115 * triceps))
      const under = bell(t - 0.5, 0.07) * line([0.45, 0], [0.9, 1])(aside), between = line([0.4, 0], [0.55, 1], [0.8, 1], [0.95, 0])(t) * bell(ahead + 0.05, 0.28)
      out(cut, v, held * (0.0015 * cap + 0.0015 * biceps + 0.0015 * triceps - 0.0042 * under - 0.0032 * between))
    }
    for (let v = 0; v < count; v++) {
      if (!below[v]) continue
      const t = dot(sub(p(v), elbow), fore) / reach
      out(bulk, v, below[v] * 0.0035 * line([-0.08, 0], [0.22, 1], [0.45, 0.6], [0.8, 0])(t))
      out(soft, v, below[v] * -0.002 * line([-0.1, 0], [0.05, 1], [0.6, 1], [0.95, 0.4], [1.05, 0])(t))
    }

    const knee = at(`${side}_lowleg`), ankle = at(`${side}_foot`), shin = knee[1] - ankle[1], thigh = hip - knee[1], leg = share(new RegExp(`^${side}_(upleg|lowleg|foot|talocrural)`))
    for (let v = 0; v < count; v++) {
      if (!leg[v] || anyArm[v] > 0.01) continue
      const [x, y, z] = sub(p(v), knee), inside = -x * s, r = Math.hypot(x, z) || 1, held = leg[v]
      const down = -y / shin, rear = line([0.1, 0], [0.75, 1])(-z / r), low = line([-0.02, 0], [0.02, 1])(inside)
      // two heads of the calf, the inner one lower and fuller, ending in a step over the cord of the heel
      const head = (1 - low) * line([0.04, 0], [0.24, 1], [0.36, 0.7], [0.48, 0])(down) + low * line([0.04, 0], [0.28, 1], [0.42, 0.75], [0.54, 0])(down)
      out(bulk, v, held * 0.0065 * head * Math.max(rear, 0.55 * line([0.3, 0], [0.9, 1])(Math.abs(x) / r)))
      out(cut, v, held * (0.002 * head * rear - 0.0028 * rear * bell(down - 0.55 - 0.05 * low, 0.06) - 0.0018 * rear * bell(x, 0.007) * line([0.12, 0], [0.24, 1], [0.4, 1], [0.5, 0])(down)))
      const up = y / thigh, fore = line([0, 0], [0.7, 1])(z / r)
      out(bulk, v, held * 0.0085 * fore * line([0.12, 0], [0.45, 1], [0.7, 0.7], [0.92, 0])(up))
      // the drop of muscle on the inner side over the knee, and a smaller one higher up outside
      const drop = bell(up - 0.17, 0.075) * bell(inside - 0.036, 0.02) * line([-0.01, 0], [0.02, 1])(z), high = bell(up - 0.25, 0.09) * bell(inside + 0.04, 0.02) * line([-0.01, 0], [0.02, 1])(z)
      out(bulk, v, held * (0.006 * drop + 0.004 * high))
      out(cut, v, held * (0.002 * drop + 0.0015 * high - 0.002 * fore * bell(up - 0.13, 0.03) * bell(x, 0.03)))
    }
  }

  const deep = line([0.01, 0], [0.07, 1])
  for (let v = 0; v < count; v++) {
    const [x, y0, z] = p(v), y = y0 - hip, wide = Math.abs(x), trunk = 1 - anyArm[v]
    if (y < 0.1 || trunk <= 0) continue
    // the plate of the chest: full over a clear lower edge that rises to the armpit, flat on the breastbone
    const edge = 0.335 + 0.25 * Math.max(0, wide - 0.09), plate = line([edge - 0.04, 0], [edge + 0.024, 1], [0.4, 0.7], [0.46, 0])(y) * line([0, 0], [0.06, 1], [0.085, 1], [0.15, 0])(wide) * deep(z)
    out(chest, v, trunk * 0.0115 * plate)
    out(cut, v, trunk * deep(z) * (-0.001 * bell(x, 0.02) * line([0.1, 0], [0.18, 1], [0.44, 1], [0.5, 0])(y) - 0.0022 * bell(y - edge + 0.022, 0.014) * line([0.02, 0], [0.05, 1], [0.12, 1], [0.16, 0])(wide)))
    // the wide muscle of the back opens upwards to the armpit
    const flank = line([0.13, 0], [0.27, 1], [0.31, 0.6], [0.355, 0])(y) * line([0.07, 0], [0.13, 1])(wide) * line([-0.05, 1], [0.04, 0])(z)
    out(bulk, v, trunk * 0.0095 * flank)
    // two ropes beside the spine, and the furrow of the spine between them
    const rear = line([-0.06, 1], [-0.02, 0])(z)
    out(bulk, v, trunk * rear * 0.004 * bell(wide - 0.042, 0.022) * line([0.02, 0], [0.12, 1], [0.35, 0.8], [0.5, 0])(y))
    out(cut, v, trunk * rear * -0.003 * bell(x, 0.012) * line([0.03, 0], [0.12, 1], [0.42, 1], [0.52, 0])(y))
  }
  // from the neck down to the shoulder a slope instead of a corner; the neck itself belongs to the join with the head
  const body = share(/spine3|c_neck|clavicle|neck_twist|uparm/), corner = at('l_uparm')
  for (let v = 0; v < count; v++) {
    const [x, y0, z] = p(v), y = y0 - corner[1], wide = Math.abs(x)
    if (!body[v] || y < -0.06 || wide < 0.03) continue
    const slope = line([0.035, 0], [0.07, 1], [0.1, 0.85], [0.17, 0])(wide) * line([-0.03, 0], [0.01, 1], [0.05, 1], [0.085, 0])(y) * line([-0.11, 0.6], [-0.05, 1], [0.05, 0])(z)
    bulk[v * 3 + 1] += body[v] * 0.017 * slope
    bulk[v * 3 + 2] -= body[v] * 0.004 * slope
  }
  return { bulk, chest, cut, soft }
}
