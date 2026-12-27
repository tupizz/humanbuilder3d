// The two ways of drawing that the atlas ribbons are compared with. For the comparison only.
import * as THREE from 'three/webgpu'
import { attribute, dot, float, floor, fract, mix, sin, smoothstep, step, uniform, vec2, vec4 } from 'three/tsl'
import type { Head } from '../../head/head.ts'
import { add, cross, normalize, scale, smoothstep as smooth, type V3 } from '../../head/math.ts'
import { createRng } from '../../person/rng.ts'
import { vertexNormals } from '../../person/part.ts'
import { Column, type Strand } from '../../hair/strand.ts'
import { placesOf } from '../../hair/places.ts'
import { scalpOf } from '../../hair/scalp.ts'
import type { HairSpec } from '../../hair/spec.ts'

/** Every lock taken apart into `each` single hairs of `width` mm. */
export function fibres(locks: Strand[], each: number, width: number): Strand[] {
  const random = createRng(1, 'fibres')
  const out: Strand[] = []
  for (const s of locks) {
    if (s.column === Column.hair) { out.push(s); continue }
    const n = s.points.length / 3
    const at = (i: number): V3 => [s.points[i * 3], s.points[i * 3 + 1], s.points[i * 3 + 2]]
    for (let k = 0; k < each; k++) {
      const a = random.range(0, 6.283), r = s.width * Math.sqrt(random.next()), end = 0.7 + 0.3 * random.next()
      const points: number[] = []
      for (let i = 0; i < n; i++) {
        const t = (i / (n - 1)) * end * (n - 1), j = Math.min(n - 2, Math.floor(t)), f = t - j
        const A = at(j), B = at(j + 1)
        const p: V3 = [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, A[2] + (B[2] - A[2]) * f]
        const d = normalize([B[0] - A[0], B[1] - A[1], B[2] - A[2]])
        const u = normalize(cross(d, [0.3, 0.2, 0.93])), v = cross(d, u)
        points.push(...add(p, add(scale(u, r * Math.cos(a)), scale(v, r * Math.sin(a)))))
      }
      out.push({ ...s, points, width: width / 2000, tip: 0.4, column: Column.hair, from: 0, random: Math.min(1, Math.max(0, s.random + 0.3 * (random.next() - 0.5))) })
    }
  }
  return out
}

/** Copies of the scalp one over another; each fibre is a dot that survives up to its own height. */
export function shells(head: Head, spec: HairSpec, seed: number, count: number, height: number): { mesh: THREE.Mesh; triangles: number; bytes: number; dispose(): void } {
  const scalp = scalpOf(placesOf(head), spec, seed)
  const normals = vertexNormals(head.positions, head.indices)
  const n = head.zone.length
  const share = new Float32Array(n), flow = new Float32Array(n * 3), place = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) {
    const p: V3 = [head.positions[i * 3], head.positions[i * 3 + 1], head.positions[i * 3 + 2]], q = scalp.local(p)
    share[i] = head.zone[i] === 4 ? 0 : scalp.density(q) * smooth(0, 6, scalp.inside(q))
    flow.set(scalp.comb(q, [normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]]), i * 3)
    // Seen from above the crown, stretched so that a cell keeps its size down the sides.
    const l = Math.hypot(q[0], q[1] - 30, q[2]) || 1, polar = Math.acos((q[1] - 30) / l), a = Math.atan2(q[2], q[0])
    place.set([polar * 90 * Math.cos(a), polar * 90 * Math.sin(a)], i * 2)
  }
  const kept: number[] = []
  for (let t = 0; t < head.indices.length; t += 3) if (Math.max(share[head.indices[t]], share[head.indices[t + 1]], share[head.indices[t + 2]]) > 0) kept.push(head.indices[t], head.indices[t + 1], head.indices[t + 2])
  const position = new Float32Array(n * count * 3), normal = new Float32Array(n * count * 3), info = new Float32Array(n * count * 4), index = new Uint32Array(kept.length * count)
  for (let k = 0; k < count; k++) {
    const t = k / (count - 1)
    for (let i = 0; i < n; i++) {
      const v = k * n + i
      for (let c = 0; c < 3; c++) {
        position[v * 3 + c] = head.positions[i * 3 + c] + ((normals[i * 3 + c] + (spec.curl === 'coily' ? 0 : flow[i * 3 + c] * 1.8 * t)) * height * t * Math.min(1, share[i] * 1.5)) / 1000
        normal[v * 3 + c] = normals[i * 3 + c]
      }
      info.set([share[i], t, place[i * 2], place[i * 2 + 1]], v * 4)
    }
    for (let i = 0; i < kept.length; i++) index[k * kept.length + i] = kept[i] + k * n
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(position, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  g.setAttribute('shell', new THREE.BufferAttribute(info, 4))
  g.setIndex(new THREE.BufferAttribute(index, 1))
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.6 })
  m.alphaToCoverage = true
  m.blending = THREE.CustomBlending
  m.blendSrc = THREE.OneFactor
  m.blendDst = THREE.ZeroFactor
  m.blendSrcAlpha = THREE.ZeroFactor
  m.blendDstAlpha = THREE.OneFactor
  const s = attribute<'vec4'>('shell', 'vec4')
  const cell = s.zw.mul(spec.curl === 'coily' ? 0.9 : 1.5)
  const id = floor(cell), f = fract(cell).sub(0.5)
  const hash = (k: number) => fract(sin(dot(id, vec2(127.1 + k, 311.7 - k))).mul(43758.5453))
  const tall = hash(0).mul(0.6).add(0.4)
  const d = f.sub(vec2(hash(3), hash(7)).sub(0.5).mul(0.5)).length()
  const radius = float(0.5).mul(float(1).sub(s.y.mul(0.6)))
  m.opacityNode = smoothstep(radius, radius.mul(0.6), d).mul(step(s.y, tall)).max(step(s.y, 0.01)).mul(smoothstep(0.1, 0.7, s.x))
  const c = uniform(new THREE.Color().setRGB(...spec.color))
  m.colorNode = vec4(mix(c.mul(0.2), c.mul(1.6), s.y).mul(hash(11).mul(0.6).add(0.7)), 1)
  const mesh = new THREE.Mesh(g, m)
  const bytes = Object.values(g.attributes).reduce((b, a) => b + (a as THREE.BufferAttribute).array.byteLength, index.byteLength)
  return { mesh, triangles: index.length / 3, bytes, dispose: () => (g.dispose(), m.dispose()) }
}
