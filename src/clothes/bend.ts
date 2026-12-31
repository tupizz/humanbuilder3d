/** The front of a shirt and two separate trouser legs in a deep bend. */
import { BONES } from '../body/skeleton.ts'
import type { JoinedPerson } from '../person/join.ts'
import type { Vec3 } from '../person/vec.ts'
import { cross, dot, lerp, normalize, sub } from '../person/vec.ts'
import { at, smooth } from './drape.ts'
import type { Tee } from './shirt.ts'
import type { Legs } from './trousers.ts'

const pelvis = at('pelvis'), left = at('thigh_l'), right = at('thigh_r')
const unit = (x: number, y: number, z: number) => {
  const n = Math.hypot(x, y, z) || 1
  return [x / n, y / n, z / n]
}

export function lapFit(shirt: Tee, trousers: Legs, hem: number, rest: Vec3[], short: boolean) {
  const lower = trousers.positions, upper = shirt.positions, hip = rest[left][1]
  const thigh = hip - rest[at('calf_l')][1], waist: number[] = [], inseam: number[] = []
  for (let i = 0; i < shirt.outer; i++) {
    const v = 3 * i, x = upper[v], y = upper[v + 1] - hem, z = upper[v + 2]
    const w = smooth(0.395, 0.165, y) * smooth(-0.046, 0.068, z) * smooth(0.4, 0.1, shirt.arm[i])
    if (w) waist.push(v, w, x * (1 - 0.06 * smooth(0.24, 0, y)), 0.128 + 0.43 * y, z + 0.019 * smooth(0.25, 0, y), Math.max(0, 0.2 - y) * smooth(0, 0.09, z))
  }
  for (let i = 0; short && i < trousers.outer; i++) {
    const v = 3 * i, y = lower[v + 1], x = Math.abs(lower[v])
    if (x > 0.15 || y < hip - thigh - 0.01) continue
    // The seam stays near the pelvis. Only the two panels on its sides follow the knees.
    const seat = smooth(-0.075, -0.13, lower[v + 2]) * smooth(trousers.fork, trousers.fork + 0.08, y)
    const hold = (1 - seat) * smooth(-0.215, -0.115, lower[v + 2]) * smooth(0.148, 0.016, x) * smooth(hip + 0.07, trousers.fork + 0.025, y) * smooth(trousers.fork - 0.115, trousers.fork - 0.015, y)
    const split = smooth(trousers.fork + 0.006, trousers.fork - 0.03, y)
    if (hold || split) inseam.push(v, hold, split, trousers.leg[i], Math.max(0, (hip - y) / thigh))
  }
  return (high: Float32Array, low: Float32Array, J: Vec3[], down: Vec3, thighs: number[][], bend: number) => {
    const L = J[left], R = J[right], origin = J[pelvis]
    const axis = unit(L[0] - R[0], L[1] - R[1], L[2] - R[2])
    if (bend) {
      // Spread the shortening across the front panel. Sliding successive rows up into
      // the same belly crease used to turn the fabric inside out.
      const up = unit(-down[0], -down[1], -down[2])
      const front = unit(axis[1] * up[2] - axis[2] * up[1], axis[2] * up[0] - axis[0] * up[2], axis[0] * up[1] - axis[1] * up[0])
      // The last rows reach along the thighs and fall towards the lap.
      // Moving them along the torso normal would leave a horizontal ledge.
      const lap = unit(thighs[0][0] + thighs[1][0], thighs[0][1] + thighs[1][1], thighs[0][2] + thighs[1][2])
      for (let i = 0; i < waist.length; i += 6) {
        const v = waist[i], w = bend * waist[i + 1]
        for (let k = 0; k < 3; k++) {
          const target = origin[k] + axis[k] * waist[i + 2] + up[k] * waist[i + 3] + front[k] * waist[i + 4]
            + (0.56 * lap[k] - (k === 1 ? 0.13 : 0)) * waist[i + 5]
          high[v + k] += w * (target - high[v + k])
        }
      }
    }
    const drift = axis.reduce((d, a, k) => d + a * (thighs[0][k] + thighs[1][k]) / 2, 0)
    for (let i = 0; i < inseam.length; i += 5) {
      const v = inseam[i], lift = bend * inseam[i + 1], side = inseam[i + 3]
      let distance = -drift * inseam[i + 4]
      for (let k = 0; k < 3; k++) {
        low[v + k] += lift * (origin[k] - low[v + k]) * (k === 1 ? 0.72 : 0.36)
        distance += axis[k] * (low[v + k] - (L[k] + R[k]) / 2)
      }
      // Smooth contact around a moving mid-plane, with a little space between the two hems.
      const d = 0.002 - side * distance
      const move = (Math.max(0, d) + Math.max(0, 0.016 - Math.abs(d)) ** 2 / 0.064) * inseam[i + 2] * side
      for (let k = 0; k < 3; k++) low[v + k] += move * axis[k]
    }
  }
}

/** A linear blend of two clear poses can cross the other leg. Restore the
 * separating plane after blending, in the same space as the skinned vertices.
 * The transpose of each stitch's blended bone matrix gives its direction of
 * correction before skinning. This only changes the shorts. */
export function separate(legs: Legs) {
  const { positions, skinIndex, skinWeight, fork, leg } = legs, near: number[] = []
  for (let i = 0; i < positions.length; i += 3) {
    // Turned-in stitches can lie over the centre line even at rest.
    const side = leg[i / 3] ?? (BONES[skinIndex[i / 3 * 4]].endsWith('_l') ? 1 : -1)
    if (!side || Math.abs(positions[i]) > 0.13 || positions[i + 1] > fork + 0.012) continue
    near.push(i, side, smooth(fork + 0.012, fork - 0.024, positions[i + 1]))
  }
  // A fitted stitch can catch the opposite thigh while its neighbours move
  // together. Limit that isolated displacement, keeping the rest curvature.
  const adjacent = new Map<number, number[]>()
  for (let t = 0; t < legs.outerIndices; t++) {
    const v = legs.indices[t] * 3
    if (Math.abs(positions[v]) > 0.09 || positions[v + 1] > fork - 0.028) continue
    if (!adjacent.has(v)) adjacent.set(v, [])
    adjacent.get(v)!.push(legs.indices[t % 3 === 2 ? t - 2 : t + 1] * 3)
  }
  const interior = [...adjacent].filter(([, neighbours]) => neighbours.length >= 5)
  const knees = [at('calf_l'), at('calf_r')]
  return (cloth: Float32Array, J: Vec3[], matrices: Float64Array) => {
    const L = J[left], R = J[right], K = J[knees[0]], Q = J[knees[1]]
    const along = unit(K[0] + Q[0] - L[0] - R[0], K[1] + Q[1] - L[1] - R[1], K[2] + Q[2] - L[2] - R[2])
    const tilt = along.reduce((s, a, k) => s + a * (L[k] - R[k]), 0)
    const axis = unit(L[0] - R[0] - along[0] * tilt, L[1] - R[1] - along[1] * tilt, L[2] - R[2] - along[2] * tilt)
    const offset = axis.reduce((s, a, k) => s - a * (L[k] + R[k]) / 2, 0)
    for (const [v, neighbours] of interior) {
      let x = cloth[v] - positions[v], y = cloth[v + 1] - positions[v + 1], z = cloth[v + 2] - positions[v + 2]
      for (const u of neighbours) {
        x -= (cloth[u] - positions[u]) / neighbours.length
        y -= (cloth[u + 1] - positions[u + 1]) / neighbours.length
        z -= (cloth[u + 2] - positions[u + 2]) / neighbours.length
      }
      const tension = smooth(0.008 ** 2, 0.022 ** 2, x * x + y * y + z * z)
      cloth[v] -= x * tension
      cloth[v + 1] -= y * tension
      cloth[v + 2] -= z * tension
    }
    for (let i = 0; i < near.length; i += 3) {
      const v = near[i], side = near[i + 1], b = v / 3 * 4
      let x = 0, y = 0, z = 0, d = offset
      for (let j = b; j < b + 4; j++) for (let k = 0; k < 3; k++) {
        const u = skinIndex[j] * 12 + 4 * k, w = skinWeight[j] * axis[k]
        x += w * matrices[u]
        y += w * matrices[u + 1]
        z += w * matrices[u + 2]
        d += w * matrices[u + 3]
      }
      const gap = side * (d + x * cloth[v] + y * cloth[v + 1] + z * cloth[v + 2])
      if (gap >= 0.004) continue
      const by = side * near[i + 2] * (0.004 - gap) / Math.max(0.1, x * x + y * y + z * z)
      cloth[v] += by * x
      cloth[v + 1] += by * y
      cloth[v + 2] += by * z
    }
  }
}

/** Soft contact on the inside of the thigh. A triangle straddling the opening
 * must still be drawn below it, even when the two bare thighs intersect.
 * Keep the measured body untouched and use its original folds and skeleton. */
export function underShorts({ positions, skinIndex }: JoinedPerson, legs: Legs, target = positions.slice()) {
  let hem = Infinity
  for (let i = 1; i < legs.outer * 3; i += 3) hem = Math.min(hem, legs.positions[i])
  target.set(positions)
  for (let v = 0; v < positions.length; v += 3) {
    const x = positions[v], y = positions[v + 1] - hem, z = Math.abs(positions[v + 2])
    if (y < -0.056 || y > 0.115 || Math.abs(x) > 0.048 || z > 0.092) continue
    const name = BONES[skinIndex[v / 3 * 4]]
    const side = name.endsWith('_l') ? 1 : name.endsWith('_r') ? -1 : 0
    const d = 0.025 - side * x
    const pressure = smooth(-0.056, -0.007, y) * smooth(0.115, 0.056, y) * smooth(0.092, 0.045, z)
    target[v] += side * pressure * (Math.max(0, d) + Math.max(0, 0.016 - Math.abs(d)) ** 2 / 0.064)
  }
  return target
}

/** In a two-legged squat the lower panel follows a tangent to the lap.
 * A quadratic turns from that tangent back to the shirt at the chest. */
export function restOnLap(shirt: Tee, trousers: Legs, hem: number) {
  const panel: number[] = [], chest: number[] = []
  for (let v = 0; v < shirt.outer; v++) {
    const i = v * 3, x = shirt.positions[i], h = shirt.positions[i + 1] - hem, z = shirt.positions[i + 2]
    if (Math.abs(h - 0.435) < 0.03 && z > 0 && Math.abs(x) < 0.06) chest.push(i)
    const w = smooth(0.46, 0.33, h) * smooth(-0.068, 0.085, z) * smooth(0.4, 0.1, shirt.arm[v])
    const underArm = smooth(0.21, 0.34, h) * smooth(0.065, 0.14, Math.abs(x))
    if (w) panel.push(i, w, x, h, underArm)
  }
  return (high: Float32Array, low: Float32Array, J: Vec3[]) => {
    const L = J[left], R = J[right], K = J[at('calf_l')], Q = J[at('calf_r')]
    const origin = lerp(L, R, 0.5), along = normalize(sub(lerp(K, Q, 0.5), origin))
    const axis = normalize(sub(L, R)), up = normalize(cross(along, axis))
    const lean = dot(normalize(sub(J[at('spine_03')], J[pelvis])), along)
    const bend = smooth(-0.69, -0.51, lean)
    if (!bend || !chest.length) return
    const project = (p: Float32Array, i: number, a: Vec3) => (p[i] - origin[0]) * a[0] + (p[i + 1] - origin[1]) * a[1] + (p[i + 2] - origin[2]) * a[2]
    const height = chest.reduce((sum, i) => sum + project(high, i, up), 0) / chest.length
    const depth = chest.reduce((sum, i) => sum + project(high, i, along), 0) / chest.length
    // The top of the waistband is sometimes farther forward than the
    // chest, especially halfway down. Measure its leading diagonal.
    let waist = 0
    for (let i = 0; i < 3 * trousers.outer; i += 3) {
      if (trousers.positions[i + 1] < hem - 0.025) continue
      waist = Math.max(waist, project(low, i, along) + project(low, i, up))
    }
    const tangent = depth - 0.12 * lean
    const extra = Math.min(0.055, Math.max(0, waist - 0.23 - 1.5 * (tangent - 0.084)))
    const turn = Math.max(tangent + extra, Math.min(0.135, waist - 0.16))
    const reach = Math.max(0.191, 0.16 + (tangent + extra) * 0.255) + 0.006 * smooth(-0.2, -0.48, lean)
    const side = dot(sub(lerp(L, K, 1 / 3), origin), axis)
    // Estimate the thigh surface at the inner edge and at its crown.
    const support = new Float64Array(4), surface: number[] = []
    for (let i = 0; i < trousers.outer * 3; i += 3) {
      const x = Math.abs(project(low, i, axis)), s = project(low, i, along)
      if (s < 0.155) continue
      if (s < 0.38) surface.push(project(low, i, axis), s, project(low, i, up))
      if (x < side - 0.05) continue
      const y = project(low, i, up), offset = 30 * (x - side) ** 2
      for (let end = 0; end < 2; end++) {
        const z = y - 42 * (s - reach - 0.1 * end) ** 2
        support[end] = Math.max(support[end], z - offset)
        support[2 + end] = Math.max(support[2 + end], z)
      }
    }
    // Preserve the arm clearance already fitted beside the chest when
    // the elbow hangs directly below the shoulder.
    const leftArm = smooth(0.09, 0.055, dot(sub(J[at('lowerarm_l')], J[at('upperarm_l')]), axis))
    const rightArm = smooth(0.09, 0.055, dot(sub(J[at('upperarm_r')], J[at('lowerarm_r')]), axis))
    for (let j = 0; j < panel.length; j += 5) {
      const i = panel[j], x = panel[j + 2], h = panel[j + 3]
      const w = bend * panel[j + 1] * (1 - panel[j + 4] * (x > 0 ? leftArm : rightArm))
      // The last 13 cm of the pattern cover about 10 cm of the lap.
      // The rest rises from the lap to the chest.
      const t = Math.max(0, (h - 0.13) / 0.305), u = 1 - t
      const out = smooth(side, side + 0.037, Math.abs(x))
      const near = support[0] + (support[2] + 0.007 - support[0]) * out
      const far = support[1] - 0.008 + (support[3] - support[1] + 0.011) * out
      const slope = (far - near) / 0.1
      const dip = 0.012 * smooth(0.86 * side, 0, Math.abs(x))
      const d = Math.max(0, 0.13 - h) * 0.78
      const s = u * u * reach + 2 * t * u * turn + t * t * depth + d - dip * smooth(0.19, 0, h)
      const y = (1 - t * t) * (near + 0.006 - dip) + 2 * t * u * ((turn - reach) * slope + 0.34 * extra) + t * t * height + d * (slope + 0.9 * (0.1 - d))
      // At the splayed knees the crown moves outward. Support the cloth
      // on nearby stitches too, with a rounded contact patch.
      let lift = 0
      if (s > 0.14 && Math.abs(x) > 0.02) {
        for (let k = 0; k < surface.length; k += 3) {
          const d = surface[k + 2] + 0.0066 - y - 30 * ((surface[k] - x) ** 2 + (surface[k + 1] - s) ** 2)
          lift = Math.max(lift, d)
        }
        lift *= smooth(0.14, 0.174, s) * smooth(0.02, 0.052, Math.abs(x))
      }
      const spread = x + 0.021 * Math.sign(x) * smooth(0.103, -0.015, shirt.positions[i + 2])
      for (let k = 0; k < 3; k++) high[i + k] += w * (origin[k] + axis[k] * spread + along[k] * s + up[k] * (y + lift) - high[i + k])
    }
  }
}
