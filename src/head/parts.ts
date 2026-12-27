// What sits in and on the head: eyeballs, corneas, teeth, tongue, brows and lashes. Metres.
import { add, cross, dot, lerp, mix, normalize, scale, sub, type V3 } from './math.ts'
import { createRng } from '../person/rng.ts'
import type { Head } from './head.ts'
import type { Person } from '../person/person.ts'

export type Part = { positions: Float32Array; indices: Uint32Array }

function builder() {
  const positions: number[] = [], indices: number[] = []
  return {
    vertex(p: V3) {
      positions.push(p[0], p[1], p[2])
      return positions.length / 3 - 1
    },
    triangle: (a: number, b: number, c: number) => void indices.push(a, b, c),
    quad: (a: number, b: number, c: number, d: number) => void indices.push(a, b, c, a, c, d),
    done: (): Part => ({ positions: new Float32Array(positions), indices: new Uint32Array(indices) }),
  }
}
type Builder = ReturnType<typeof builder>

// Surface of revolution about the forward axis: profile of [radius, forward offset] pairs, in mm.
function turned(b: Builder, centre: V3, profile: [number, number][], segments = 48) {
  let previous: number[] | undefined
  for (const [r, z] of profile) {
    const ring = Array.from({ length: segments }, (_, i) => {
      const a = (i / segments) * 2 * Math.PI
      return b.vertex(add(centre, scale([Math.cos(a) * r, Math.sin(a) * r, z], 0.001)))
    })
    if (previous) for (let i = 0; i < segments; i++) b.quad(previous[i], previous[(i + 1) % segments], ring[(i + 1) % segments], ring[i])
    previous = ring
  }
}

const arc = (radius: number, from: number, to: number, steps: number, shift = 0): [number, number][] =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180
    return [radius * Math.sin(a), shift + radius * Math.cos(a)]
  })

export const IRIS_RADIUS = 5.85

export function eyeballs(head: Head) {
  const sclera = builder(), iris = builder(), pupil = builder(), cornea = builder()
  for (const centre of head.eyes) {
    turned(sclera, centre, arc(12, 180, 29.2, 22))
    turned(iris, centre, [[IRIS_RADIUS, 10.47], [4.4, 10.15], [3, 10.05], [1.9, 10.05]])
    turned(pupil, centre, [[1.9, 10.05], [1, 10.02], [0.01, 10]])
    turned(cornea, centre, arc(7.8, 49.5, 0.1, 12, 5.3))
  }
  return { sclera: sclera.done(), iris: iris.done(), pupil: pupil.done(), cornea: cornea.done() }
}

// A rounded box in a local frame, for teeth and the tongue.
function blob(b: Builder, centre: V3, axes: [V3, V3, V3], squareness: number, segments = 10) {
  const power = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), squareness)
  const rings: number[][] = []
  // Mirrored axes turn the surface inside out unless the winding turns with them.
  const [u, v, w] = axes
  const mirrored = dot(cross(u, v), w) < 0
  for (let j = 0; j <= segments; j++) {
    const lat = (j / segments - 0.5) * Math.PI
    rings.push(Array.from({ length: segments * 2 }, (_, i) => {
      const lon = (i / segments) * Math.PI
      const local = [power(Math.cos(lat) * Math.sin(lon)), power(Math.sin(lat)), power(Math.cos(lat) * Math.cos(lon))]
      let p = centre
      for (let k = 0; k < 3; k++) p = add(p, scale(axes[k], local[k]))
      return b.vertex(p)
    }))
  }
  for (let j = 0; j < segments; j++) {
    for (let i = 0; i < segments * 2; i++) {
      const k = (i + 1) % (segments * 2)
      if (mirrored) b.quad(rings[j][i], rings[j + 1][i], rings[j + 1][k], rings[j][k])
      else b.quad(rings[j][i], rings[j][k], rings[j + 1][k], rings[j + 1][i])
    }
  }
}

// Widths of the teeth from the middle outwards, mm.
const toothWidth = [8.4, 6.6, 7.6, 7, 6.8, 10]

export function mouthParts(head: Head) {
  const upper = builder(), lower = builder(), tongue = builder(), gums = builder()
  const sto = head.landmarks.sto
  const mm = 0.001
  const halfMouth = head.shape.mouthWidth / 2
  const arch = (b: Builder, lowerJaw: boolean) => {
    const depth = 36, half = Math.min(30, halfMouth + 5), front = lowerJaw ? -12.5 : -10
    const at = (s: number): V3 => [half * Math.sin(s * 1.5), 0, front - depth * (1 - Math.cos(s * 1.5))]
    const lengthTotal = toothWidth.reduce((a, w) => a + w)
    for (const side of [-1, 1]) {
      let run = 0
      for (const [i, width] of toothWidth.entries()) {
        const s = (run + width / 2) / lengthTotal
        run += width
        const p = at(s), q = at(s + 0.01)
        const tangent = normalize([(q[0] - p[0]) * side, 0, q[2] - p[2]])
        const out = normalize(cross([0, 1, 0], tangent))
        const w = width * (lowerJaw ? 0.86 : 1) * 0.49
        const tall = (i < 3 ? 4.8 : 4) * (lowerJaw ? 0.9 : 1)
        const thick = i < 2 ? 1.6 : i < 3 ? 2.6 : 3.8
        const y = lowerJaw ? -tall - 0.4 : tall - 1.6
        const centre = add(sto, scale([p[0] * side, y, p[2]], mm))
        blob(b, centre, [scale(tangent, w * mm), [0, tall * mm, 0], scale(out, thick * mm)], 0.55, 8)
        blob(gums, add(centre, [0, (lowerJaw ? -tall : tall) * mm, -0.6 * mm]), [scale(tangent, (w + 0.7) * mm), [0, 2.8 * mm, 0], scale(out, (thick + 0.9) * mm)], 0.8, 6)
      }
    }
  }
  arch(upper, false)
  arch(lower, true)
  blob(tongue, add(sto, [0, -7.5 * mm, -34 * mm]), [[16 * mm, 0, 0], [0, 5 * mm, 0], [0, 1.5 * mm, 21 * mm]], 0.85, 14)
  return { upper: upper.done(), lower: lower.done(), tongue: tongue.done(), gums: gums.done() }
}

// Depth of the face at (x, y), from the front, on a subset of triangles.
function frontDepth(positions: Float32Array, indices: Uint32Array, low: number, high: number) {
  const near: number[] = []
  for (let t = 0; t < indices.length; t += 3) {
    const y = positions[indices[t] * 3 + 1], z = positions[indices[t] * 3 + 2]
    if (y > low && y < high && z > 0) near.push(t)
  }
  return (x: number, y: number) => {
    let best = -Infinity
    for (const t of near) {
      const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3
      const ax = positions[a] - x, ay = positions[a + 1] - y, bx = positions[b] - x, by = positions[b + 1] - y
      const cx = positions[c] - x, cy = positions[c + 1] - y
      const wa = bx * cy - by * cx, wb = cx * ay - cy * ax, wc = ax * by - ay * bx
      if ((wa >= 0 && wb >= 0 && wc >= 0) || (wa <= 0 && wb <= 0 && wc <= 0)) {
        const sum = wa + wb + wc
        if (sum !== 0) best = Math.max(best, (wa * positions[a + 2] + wb * positions[b + 2] + wc * positions[c + 2]) / sum)
      }
    }
    return best
  }
}

// One tapered hair bent along three points.
function hair(b: Builder, root: V3, mid: V3, tip: V3, width: number) {
  const side = scale(normalize(cross(sub(tip, root), [0, 0, 1])), width / 2)
  const a = b.vertex(sub(root, side)), c = b.vertex(add(root, side))
  const d = b.vertex(sub(mid, scale(side, 0.7))), e = b.vertex(add(mid, scale(side, 0.7)))
  const f = b.vertex(tip)
  b.quad(a, c, e, d)
  b.triangle(d, e, f)
}

export function brows(head: Head, person: Person): Part {
  const random = createRng(person.seed, 'face.brows')
  const b = builder()
  const eyeY = (head.landmarks.en[1] + head.landmarks.ex[1]) / 2
  const depth = frontDepth(head.positions, head.indices, eyeY, eyeY + 0.045)
  const male = person.sex
  const thick = lerp(5.2, 7, male) * (0.75 + random.next() * 0.55)
  const rise = lerp(5.2, 3, male) + random.normal() * 1.2
  const height = head.shape.browHeight
  const inner = Math.abs(head.landmarks.en[0]) - 0.005
  const outer = Math.abs(head.landmarks.ex[0]) + 0.006
  const count = Math.round(lerp(330, 460, male) * (0.8 + random.next() * 0.4))
  for (const side of [1, -1]) {
    // Brow spine: rises to two thirds of its length, then falls to the tail.
    const spine = (t: number): [number, number] => {
      const peak = 0.68
      const lift = t < peak ? Math.sin((t / peak) * (Math.PI / 2)) : 1 - Math.pow((t - peak) / (1 - peak), 2) * 0.75
      return [lerp(inner, outer, t), eyeY + (height * 0.62 + 2 + rise * lift) * 0.001]
    }
    for (let i = 0; i < count; i++) {
      const t = Math.pow(random.next(), 1.1)
      const [x, y] = spine(t)
      const [x1, y1] = spine(Math.min(1, t + 0.05))
      const spread = (random.next() + random.next() - 1) * thick * (1 - 0.65 * t * t) * 0.001
      const root: V3 = [side * x, y + spread, 0]
      // Hairs point up at the inner end, then along the brow.
      const lean = Math.atan2(y1 - y, x1 - x)
      const angle = lerp(1.35, lean - (spread > 0 ? 0.35 : -0.25), Math.min(1, t * 3.2)) + random.normal() * 0.12
      const length = lerp(4.2, 7.5, Math.min(1, t * 2)) * (0.7 + random.next() * 0.5) * 0.001
      const tip: V3 = [root[0] + side * Math.cos(angle) * length, root[1] + Math.sin(angle) * length, 0]
      const middle = mix(root, tip, 0.5)
      let missed = false
      for (const [p, lift] of [[root, 0.1], [middle, 0.55], [tip, 0.75]] as [V3, number][]) {
        const z = depth(p[0], p[1])
        if (z === -Infinity) missed = true
        p[2] = z + lift * 0.001
      }
      if (!missed) hair(b, root, middle, tip, 0.2 * 0.001)
    }
  }
  return b.done()
}

// The wet line that stands on the lower lid margin, and the pink body in the inner corner.
export function wetEye(head: Head) {
  const tear = builder(), caruncle = builder()
  const mm = 0.001
  head.lashes.forEach((line, index) => {
    const centre = head.eyes[index < 2 ? 0 : 1]
    if (index % 2 === 0) return
    // Just behind the margin, towards the eyeball, thinning into both corners.
    const rings = line.map((p, i) => {
      const inward = normalize(sub(centre, p))
      const at = add(p, scale(inward, 0.35 * mm))
      const along = normalize(sub(line[Math.min(i + 1, line.length - 1)], line[Math.max(i - 1, 0)]))
      const up = normalize(cross(along, inward))
      const radius = (0.12 + 0.28 * Math.sin((Math.PI * i) / (line.length - 1))) * mm
      return Array.from({ length: 6 }, (_, k) => {
        const a = (k / 6) * 2 * Math.PI
        return tear.vertex(add(at, add(scale(up, Math.cos(a) * radius), scale(inward, Math.sin(a) * radius))))
      })
    })
    for (let i = 1; i < rings.length; i++) {
      for (let k = 0; k < 6; k++) tear.quad(rings[i - 1][k], rings[i][k], rings[i][(k + 1) % 6], rings[i - 1][(k + 1) % 6])
    }
    const inner = line[0], next = line[1]
    const towards = normalize(sub(next, inner))
    const at = add(add(inner, scale(towards, 1.9 * mm)), scale(normalize(sub(centre, inner)), 1.4 * mm))
    blob(caruncle, at, [scale(towards, 1.7 * mm), [0, 1 * mm, 0], [0, 0, 0.8 * mm]], 1, 8)
  })
  return { tear: tear.done(), caruncle: caruncle.done() }
}

export function lashes(head: Head, person: Person): Part {
  const random = createRng(person.seed, 'face.lashes')
  const b = builder()
  const long = lerp(7.6, 6.4, person.sex) * (0.85 + random.next() * 0.3)
  head.lashes.forEach((line, index) => {
    const upper = index % 2 === 0
    const centre = head.eyes[index < 2 ? 0 : 1]
    const count = upper ? 130 : 45
    for (let i = 0; i < count; i++) {
      const t = 0.06 + 0.9 * random.next()
      const at = t * (line.length - 1), k = Math.min(line.length - 2, Math.floor(at))
      const root = mix(line[k], line[k + 1], at - k)
      const out = normalize(sub(root, centre))
      const length = (upper ? long : long * 0.38) * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.1))) * (0.8 + random.next() * 0.4) * 0.001
      const lid = upper ? 1 : -1
      const forward = normalize([out[0] * 0.5, out[1] * 0.4 + lid * 0.1, out[2]])
      const middle = add(root, scale(normalize(add(forward, [0, -lid * 0.3, 0])), length * 0.55))
      const tip = add(middle, scale(normalize(add(forward, [0, lid * 0.9, 0])), length * 0.5))
      hair(b, root, middle, tip, 0.17 * 0.001)
    }
  })
  return b.done()
}
