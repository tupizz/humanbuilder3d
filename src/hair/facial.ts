// Brows, lashes and beard: the same strands, short, laid on the face by its own landmarks.
import { add, clamp, cross, dot, lerp, mix, normalize, scale, smoothstep, sub, type V3 } from '../head/math.ts'
import { createRng, type Rng } from '../person/rng.ts'
import { Region } from '../head/cage.ts'
import type { Head } from '../head/head.ts'
import { shrinkage } from './grow.ts'
import { wobble } from './scalp.ts'
import { scatter, type Field, type Surface } from './surface.ts'
import { Column, type Strand } from './strand.ts'
import type { HairSpec } from './spec.ts'

const mm = 0.001

/** Depth of the face at (x, y) seen from the front, and the normal there. */
function faceFront(head: Head, normals: Float32Array, low: number, high: number) {
  const { positions: P, indices: I } = head
  // Triangles by the square of the front view they touch.
  const cell = 0.004, cells = new Map<number, number[]>()
  const place = (v: number) => Math.floor(v / cell) + 1024
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3
    if (!(P[a + 1] > low && P[a + 1] < high && P[a + 2] > head.origin[2])) continue
    const x1 = place(Math.max(P[a], P[b], P[c])), y1 = place(Math.max(P[a + 1], P[b + 1], P[c + 1]))
    for (let i = place(Math.min(P[a], P[b], P[c])); i <= x1; i++) for (let j = place(Math.min(P[a + 1], P[b + 1], P[c + 1])); j <= y1; j++) {
      const list = cells.get(i * 4096 + j)
      if (list) list.push(t)
      else cells.set(i * 4096 + j, [t])
    }
  }
  return (x: number, y: number): { p: V3; n: V3 } | undefined => {
    let best = -Infinity, normal: V3 = [0, 0, 1]
    for (const t of cells.get(place(x) * 4096 + place(y)) ?? []) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3
      const ax = P[a] - x, ay = P[a + 1] - y, bx = P[b] - x, by = P[b + 1] - y, cx = P[c] - x, cy = P[c + 1] - y
      const wa = bx * cy - by * cx, wb = cx * ay - cy * ax, wc = ax * by - ay * bx
      if (!((wa >= 0 && wb >= 0 && wc >= 0) || (wa <= 0 && wb <= 0 && wc <= 0))) continue
      const sum = wa + wb + wc
      if (sum === 0) continue
      const z = (wa * P[a + 2] + wb * P[b + 2] + wc * P[c + 2]) / sum
      if (z <= best) continue
      best = z
      normal = normalize([0, 1, 2].map((k) => wa * normals[a + k] / sum + wb * normals[b + k] / sum + wc * normals[c + k] / sum) as V3)
    }
    return best === -Infinity ? undefined : { p: [x, y, best], n: normal }
  }
}

export function brows(head: Head, spec: HairSpec, seed: number, normals: Float32Array): Strand[] {
  const random = createRng(seed, 'hair.brows')
  const l = head.landmarks
  const eyeY = (l.en[1] + l.ex[1]) / 2
  const front = faceFront(head, normals, eyeY - 0.005, eyeY + 0.05)
  const male = spec.male ? 1 : 0
  const thick = (male ? 6.6 : 5) * spec.brow * spec.adult ** 0.3
  const rise = head.shape.browArch * 3.2 + random.normal() * 0.6
  const height = head.shape.browHeight
  const inner = Math.abs(l.en[0]) - 0.0055
  const outer = Math.abs(l.ex[0]) + 0.009
  const count = Math.round((male ? 520 : 400) * spec.brow * (0.5 + 0.5 * spec.adult))
  const out: Strand[] = []
  const white = spec.grey * 0.6
  for (const side of [1, -1]) {
    const phase = random.range(0, 100)
    // The spine rises to two thirds of its length, then falls to the tail.
    const spine = (t: number): [number, number] => {
      const peak = 0.68
      const lift = t < peak ? Math.sin((t / peak) * (Math.PI / 2)) : 1 - ((t - peak) / (1 - peak)) ** 2 * 0.75
      return [lerp(inner, outer, t), eyeY + (height * 0.62 + 2 + rise * lift) * mm]
    }
    for (let i = 0; i < count; i++) {
      const t = random.next() ** 1.05
      // Thin and sparse at the two ends, the inner one soft.
      const body = smoothstep(-0.05, 0.22, t) * (1 - 0.72 * t ** 2.5)
      if (random.next() > 0.3 + 0.7 * smoothstep(-0.02, 0.2, t)) continue
      const stray = random.next() < 0.08
      const where = clamp((random.next() + random.next() - 1) * (stray ? 1.9 : 1) + wobble(seed, t * 7 + phase) * 0.15, -1.6, 1.6)
      const [x, y] = spine(t)
      const [x1, y1] = spine(Math.min(1, t + 0.05))
      const [x0, y0] = spine(Math.max(0, t - 0.05))
      const root = front(side * (x + random.normal() * 0.4 * mm), y + where * thick * body * 0.5 * mm)
      if (!root) continue
      const lean = Math.atan2(y1 - y0, x1 - x0)
      // Upright at the head, then along the arch, the upper rows falling and the lower rising to meet.
      const angle = lerp(1.45 - where * 0.15, lean - where * 0.42 + 0.06, smoothstep(0.02, 0.26, t)) + random.normal() * 0.11 - 0.25 * smoothstep(0.75, 1, t)
      const length = lerp(5.5, 9.5, smoothstep(0, 0.35, t)) * (1 - 0.3 * smoothstep(0.7, 1, t)) * (0.6 + random.next() * 0.7) * (stray ? 0.6 : 1)
      let dir: V3 = [side * Math.cos(angle), Math.sin(angle), 0]
      const points: number[] = [...add(root.p, scale(root.n, -0.1 * mm))]
      let p = root.p
      const bow = (random.next() - 0.5) * 0.25 - where * 0.12
      for (let k = 1; k <= 4; k++) {
        const c = Math.cos(bow / 4), s = Math.sin(bow / 4) * side
        dir = [dir[0] * c - dir[1] * s, dir[0] * s + dir[1] * c, 0]
        const q = add(p, scale(dir, (length / 4) * mm))
        const under = front(q[0], q[1])
        const lift = (0.2 + 0.75 * Math.sin((Math.PI * k) / 5)) * (0.5 + random.next() * 0.3) * mm
        p = [q[0], q[1], under ? under.p[2] : p[2]]
        points.push(p[0], p[1], p[2] + lift / Math.max(0.5, under?.n[2] ?? 1))
      }
      out.push({ points, width: (0.075 + random.next() * 0.04) * mm * (0.7 + 0.3 * body), tip: 0.2, column: Column.hair, from: 0, random: random.next(), white: random.next() < white })
    }
  }
  return out
}

export function lashes(head: Head, spec: HairSpec, seed: number): Strand[] {
  const random = createRng(seed, 'hair.lashes')
  const out: Strand[] = []
  // Lengths of Japanese adults (Kikuchi et al. 2015), the nearest measured with an open licence.
  const upperLength = (spec.male ? 7.3 : 8) * (0.9 + random.next() * 0.25)
  const lowerLength = spec.male ? 4.6 : 5.2
  head.lashes.forEach((line, index) => {
    const upper = index % 2 === 0
    const eye = head.eyes[index < 2 ? 0 : 1]
    const lid = upper ? 1 : -1
    const onLine = (t: number) => {
      const at = t * (line.length - 1), k = Math.min(line.length - 2, Math.floor(at))
      return mix(line[k], line[k + 1], at - k)
    }
    const groups = upper ? 19 : 13
    for (let g = 0; g < groups; g++) {
      const middle = 0.06 + (0.9 * (g + 0.5)) / groups + (random.next() - 0.5) * 0.02
      const long = (upper ? upperLength : lowerLength) * (0.55 + 0.45 * Math.sin(Math.PI * clamp(middle * 0.85 + 0.15, 0, 1))) * (0.85 + random.next() * 0.3)
      const members = upper ? 6 : 4
      for (let i = 0; i < members; i++) {
        const t = clamp(middle + ((random.next() - 0.5) * 1.1) / groups, 0.04, 0.98)
        const root = onLine(t)
        const radial = normalize(sub(root, eye))
        const sideways = (t - 0.45) * 0.7 * Math.sign(eye[0])
        const forward = normalize([radial[0] * 0.5 + sideways, radial[1] * 0.35 - lid * (upper ? 0.12 : 0.55), radial[2]])
        const reach = long * (0.6 + random.next() * 0.45) * mm
        const gather = sub(onLine(middle), root)
        const points: number[] = []
        for (let k = 0; k <= 5; k++) {
          const s = k / 5
          // Out of the lid, then curling away from the eye.
          const p = add(add(root, scale(forward, reach * s)), [0, lid * reach * (upper ? 0.55 : 0.3) * s * s, -reach * 0.12 * s * s])
          points.push(...add(p, scale(gather, 0.75 * s * s)))
        }
        out.push({ points, width: (upper ? 0.13 : 0.085) * mm, tip: 0.15, column: Column.hair, from: 0, random: random.next(), white: false })
      }
    }
  })
  return out
}

interface BeardPlace { share: number; flow: V3; length: number }

/** Where a beard grows: how dense, which way and how long at this point of the face. */
function beardAt(head: Head, spec: HairSpec, p: V3, zone: number, seed: number): BeardPlace | undefined {
  const l = head.landmarks
  if (zone === Region.lip || zone === Region.mouth || zone === Region.nostril || zone === Region.ear || zone === Region.scalp) return
  const x = p[0], ax = Math.abs(x), y = p[1], z = p[2] - head.origin[2]
  const mouth = l.sto[1], half = Math.abs(l.ch[0])
  const ragged = wobble(seed, x * 260) * 0.0022 + wobble(seed + 5, y * 240) * 0.0018
  // Cheek line: from the sideburn down to the corner of the mouth, then the moustache under the nose.
  const cheek = ax < half ? l.sn[1] - 0.0035 : mouth + 0.002 + smoothstep(half + 0.006, 0.066, ax) * 0.036
  const under = l.gn[1] - 0.038
  let share = smoothstep(0.004, -0.006, y - cheek - ragged) * smoothstep(-0.008, 0.008, y - under - ragged) * smoothstep(0.012, 0.03, z)
  if (share <= 0) return
  const moustache = y > mouth && ax < half + 0.006 && z > 0.06
  const chin = !moustache && ax < half * 0.95 && y < mouth - 0.01 && y > l.gn[1] - 0.02 && z > 0.05
  if (spec.beard === 'moustache' && !moustache) return
  if (spec.beard === 'goatee' && !moustache && !chin && !(Math.abs(ax - half) < 0.008 && y > l.gn[1] && z > 0.05)) return
  // The philtrum and the patch under the lower lip stay thinner, as do the cheeks high up.
  if (moustache && ax < 0.003) share *= 0.5
  if (!moustache && ax < half && y > mouth - 0.016 && ax > 0.006) share *= 0.35
  if (!moustache && !chin) share *= 0.75 + 0.25 * smoothstep(cheek - 0.004, cheek - 0.022, y)
  const sign = Math.sign(x) || 1
  const flow: V3 = moustache
    ? [sign * (0.55 + ax / half), -0.75, 0.05]
    : y < l.gn[1] - 0.004 ? [-sign * 0.3, -0.4, 0.5] : [sign * 0.12, -1, 0.1]
  const length = spec.beardLength * (moustache ? (spec.beard === 'full' ? 0.6 : 0.9) : chin ? 1.2 : 0.8)
  return { share: share * spec.adult, flow, length }
}

export function beardShare(head: Head, spec: HairSpec, p: V3, zone: number, seed: number): number {
  return beardAt(head, spec, p, zone, seed)?.share ?? 0
}

export function beard(head: Head, spec: HairSpec, seed: number, skin: Surface, field: Field): Strand[] {
  if (spec.beard === 'none') return []
  const random = createRng(seed, 'hair.beard')
  const zoneOf = (t: number) => head.zone[head.indices[t * 3]]
  // Roots only come from the face, so the head alone is scattered over.
  const zones = new Map<string, number>()
  const mesh = scatter(skin, (c, t) => {
    const keep = c[1] < head.landmarks.sn[1] + 0.03 && c[1] > head.landmarks.gn[1] - 0.05 && c[2] > head.origin[2]
    if (keep) zones.set(String(t), zoneOf(t))
    return keep
  })
  const stubble = spec.beard === 'stubble'
  const count = { none: 0, stubble: 3400, short: 4200, full: 3600, moustache: 900, goatee: 1600 }[spec.beard]
  const coiled = spec.curl === 'coily' || spec.curl === 'curly'
  const radius = spec.curl === 'coily' ? 1.3 : spec.curl === 'curly' ? 2 : 0.5
  const pitch = spec.curl === 'coily' ? 4 : spec.curl === 'curly' ? 9 : 14
  const shrink = coiled ? shrinkage({ radius, pitch, curl: 'curly' }) : 1
  const out: Strand[] = []
  const rough = (random: Rng) => [random.normal(), random.normal(), random.normal()] as V3
  for (let tries = 0, made = 0; made < count && tries < count * 12; tries++) {
    const root = mesh.draw(random)
    const zone = nearestZone(head, root.p)
    const place = beardAt(head, spec, root.p, zone, seed)
    if (!place || random.next() > place.share) continue
    made++
    const length = Math.max(0.4, place.length * (0.65 + random.next() * 0.7)) * shrink
    const along = sub(place.flow, scale(root.n, dot(place.flow, root.n)))
    const flow = normalize(add(normalize(along), scale(rough(random), 0.25)))
    const lift = stubble ? 0.8 : 0.45 + random.next() * 0.4
    let d = normalize(add(scale(flow, Math.cos(lift)), scale(root.n, Math.sin(lift))))
    const steps = stubble ? 1 : Math.min(8, Math.max(2, Math.round(length / 2)))
    let p: V3 = add(root.p, scale(root.n, -0.1 * mm))
    const points: number[] = [...p]
    const phase = random.range(0, 6.283)
    const side = normalize(cross(d, root.n)), other = cross(d, side)
    for (let k = 1; k <= steps; k++) {
      d = normalize(add(d, [0, -0.12 * (length / steps / 3), 0]))
      p = add(p, scale(d, (length / steps) * mm))
      field.clear(p, 0.0003 + place.share * (k / steps) * Math.min(length * 0.22, 4) * random.next() * mm)
      const a = (2 * Math.PI * k * (length / steps)) / pitch + phase
      const r = stubble ? 0 : radius * mm * Math.min(1, k / 2)
      points.push(...add(p, add(scale(side, r * Math.cos(a)), scale(other, r * Math.sin(a)))))
    }
    const width = stubble ? 0.13 : spec.beard === 'full' ? 0.2 : 0.14
    out.push({ points, width: width * mm * (0.8 + random.next() * 0.4), tip: stubble ? 0.8 : 0.25, column: Column.hair, from: 0, random: random.next(), white: random.next() < spec.grey * 1.25 })
  }
  return out
}

/** Zone of the head vertex nearest to p, from a coarse grid made once per head. */
const grids = new WeakMap<Head, Map<string, number[]>>()
function nearestZone(head: Head, p: V3): number {
  const size = 0.008
  const key = (x: number, y: number, z: number) => `${Math.floor(x / size)},${Math.floor(y / size)},${Math.floor(z / size)}`
  let grid = grids.get(head)
  if (!grid) {
    grid = new Map()
    for (let i = 0; i < head.zone.length; i++) {
      const k = key(head.positions[i * 3], head.positions[i * 3 + 1], head.positions[i * 3 + 2])
      const list = grid.get(k)
      if (list) list.push(i)
      else grid.set(k, [i])
    }
    grids.set(head, grid)
  }
  let best = 0, least = Infinity
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
    for (const v of grid.get(key(p[0] + i * size, p[1] + j * size, p[2] + k * size)) ?? []) {
      const d = (head.positions[v * 3] - p[0]) ** 2 + (head.positions[v * 3 + 1] - p[1]) ** 2 + (head.positions[v * 3 + 2] - p[2]) ** 2
      if (d < least) (least = d), (best = v)
    }
  }
  return head.zone[best]
}
