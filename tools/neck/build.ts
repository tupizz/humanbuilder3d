// GNM_DIR=... node tools/neck/build.ts : writes src/person/data/neck-1.bin, how the neck of the head model lies on the learned body.
// Each vertex of that neck gets a few vertices of the body with fixed shares, and how much the body rules there. The same
// table then fits everybody: whatever the body does, its skin says where the neck of the head goes.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { bone } from '../../src/body/skeleton.ts'
import { readSkin } from '../../src/body/skin.ts'
import { pack, small } from '../../src/head/base/file.ts'
import { cross, dot, mix, normalize, scale, sub, type V3 } from '../../src/head/math.ts'
import { bonePlace } from '../../src/person/solve.ts'
import { VERTICES } from '../gnm/model.ts'
import { readNpz } from '../gnm/npz.ts'
import { loadMhr } from '../mhr/mhr.ts'
import { around, at, edges, loop, polygons, surface, triangles } from './mesh.ts'

/** The ring of the body that is cut, counted from the notch above the breastbone, and the ring of the head that comes next, counted from below. */
const CUT = 2, FIRST = 13
/** The jaw line of the average head: the neck begins under it. */
const GONION: V3 = [0.05, 0.221, 0.062], CHIN: V3 = [0, 0.195, 0.123]
const jawLine = (z: number) => {
  const t = (z - GONION[2]) / (CHIN[2] - GONION[2])
  return GONION[1] + (t > 0 ? t * (CHIN[1] - GONION[1]) : -0.35 * t * (CHIN[2] - GONION[2])) + 0.9 * Math.max(0, -z)
}

const model = readNpz(`${process.env.GNM_DIR}/model/gnm_head.npz`), groups = model.vertex_groups.data as Float32Array
const template = model.template_vertex_positions.data as Float32Array, flat = model.quads.data as Int32Array
const outside = groups.subarray(VERTICES, VERTICES * 2)
const headPolys = Array.from({ length: flat.length / 4 }, (_, i) => [...flat.subarray(i * 4, i * 4 + 4)]).filter((q) => groups[q[0]] > 0.5)
const headAround = around(headPolys), near = new Map([...headAround.keys()].map((v) => [v, [...edges(headPolys, headAround, v).keys()]]))
/** closed rings of the neck of the head, bottom up, from the front to the person's left */
const headRings = [...headAround.keys()].filter((v) => outside[v] > 0.5 && Math.abs(template[v * 3]) < 4e-4 && template[v * 3 + 2] > 0.02 && template[v * 3 + 1] < 0.18)
  .sort((a, b) => template[a * 3 + 1] - template[b * 3 + 1]).slice(1)
  .flatMap((v) => { const ring = loop(headPolys, headAround, v, near.get(v)!.find((w) => template[w * 3] > 1e-3)!); return ring?.length === 110 ? [ring] : [] })

const body = await readSkin(readFileSync(new URL('../../src/body/data/person-2.bin', import.meta.url))), mean = body.columns[0]
const bodyPolys = polygons(loadMhr(2).triangles), bodyAround = around(bodyPolys)
const round = (ring: V3[]) => ring.reduce((sum, a, i) => sum + Math.hypot(...sub(a, ring[(i + 1) % ring.length])), 0)
const bodyRings = [...bodyAround.keys()].filter((v) => Math.abs(mean[v * 3]) < 4e-4 && mean[v * 3 + 2] > 0.02).flatMap((v) =>
  [...edges(bodyPolys, bodyAround, v).keys()].filter((w) => mean[w * 3] > 1e-3).flatMap((w) => {
    const ring = loop(bodyPolys, bodyAround, v, w)
    if (!ring) return []
    const girth = round(ring.map((a) => at(mean, a))), heights = ring.map((a) => mean[a * 3 + 1])
    return girth > 0.28 && girth < 0.52 && Math.max(...heights) - Math.min(...heights) < 0.12 ? [ring] : []
  })).sort((a, b) => mean[a[0] * 3 + 1] - mean[b[0] * 3 + 1])
const notch = bodyRings.map((r) => r[0]).reduce((a, b) => (mean[a * 3 + 2] < mean[b * 3 + 2] ? a : b))
const cut = bodyRings[CUT], above = bodyRings[CUT + 1], bottom = headRings[FIRST]

// The head model comes with a chest, which goes.
const dropped = new Set(headRings.slice(0, FIRST).flat()), isBottom = new Set(bottom)
for (const v of headAround.keys()) if (template[v * 3 + 1] < 0.0675) dropped.add(v)
for (const v of dropped) for (const w of near.get(v)!) if (!isBottom.has(w) && template[w * 3 + 1] < template[bottom[0] * 3 + 1] - 0.03) dropped.add(w)
const keep = Uint8Array.from({ length: VERTICES }, (_, v) => (headAround.has(v) && !dropped.has(v) ? 1 : 0))
const under = [...headAround.keys()].filter((v) => keep[v] && outside[v] > 0.5 && template[v * 3 + 1] < jawLine(template[v * 3 + 2]))

// How much the body rules: 1 on the lowest ring, 0 on the jaw line, as smooth as can be between.
const rule = new Float64Array(VERTICES)
for (const v of bottom) rule[v] = 1
for (let pass = 0; pass < 3000; pass++) for (const v of under) if (!isBottom.has(v)) {
  const list = near.get(v)!
  rule[v] += 1.7 * (list.reduce((sum, w) => sum + rule[w], 0) / list.length - rule[v])
}
const neck = under.filter((v) => rule[v] > 0.002)

// The average head on the average body, joint on joint, 6 mm lower as the skulls ask.
const one = new Float64Array(body.columns.length)
one[0] = 1
const joint = bonePlace(bone('head'), one), placed = template.map((v, i) => v - [0, 0.21, 0.018][i % 3] + [0, joint[1] - 0.006, joint[2]][i % 3])

// The lowest ring goes just above the cut, spread evenly along it.
const shareOfRing = (ring: V3[]) => {
  const sums = [0]
  ring.forEach((a, i) => sums.push(sums[i] + Math.hypot(...sub(a, ring[(i + 1) % ring.length]))))
  return sums.map((s) => s / sums[ring.length])
}
const line = cut.map((v, i) => mix(at(mean, v), at(mean, above[i]), 0.45)), along = shareOfRing(line)
const onLine = (t: number): V3 => {
  let i = 0
  while (i < line.length - 1 && along[i + 1] <= t) i++
  const s = (t - along[i]) / (along[i + 1] - along[i]), [a, b, c, d] = [-1, 0, 1, 2].map((k) => line[(i + k + line.length) % line.length])
  return [0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * s + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * s * s + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * s ** 3)) as V3
}
const move = new Float64Array(VERTICES * 3), spot = (v: number): V3 => [0, 1, 2].map((k) => placed[v * 3 + k] + move[v * 3 + k]) as V3
const put = (v: number, to: V3) => to.forEach((x, k) => (move[v * 3 + k] = x - placed[v * 3 + k]))
shareOfRing(bottom.map((v) => at(placed, v))).slice(0, -1).forEach((t, i) => put(bottom[i], onLine(t)))
const relax = (passes: number) => {
  for (let pass = 0; pass < passes; pass++) for (const v of under) if (!isBottom.has(v)) {
    const list = near.get(v)!
    for (let k = 0; k < 3; k++) move[v * 3 + k] = list.reduce((sum, w) => sum + move[w * 3 + k], 0) / list.length
  }
}
relax(3000)

// Then on to the skin of the body and at ease on it, turn by turn.
const patch = triangles(bodyPolys).filter((t) => mean[t[0] * 3 + 1] > mean[notch * 3 + 1] - 0.05 && Math.abs(mean[t[0] * 3]) < 0.13 && mean[t[0] * 3 + 1] < joint[1] + 0.12), onSkin = surface(mean, patch)
for (const passes of [30, 20, 12, 8, 5, 3, 2, 1, 1]) {
  for (const v of under) if (!isBottom.has(v)) put(v, onSkin(spot(v)).at)
  relax(passes)
}
for (const v of neck) if (!isBottom.has(v)) put(v, onSkin(spot(v)).at)

// A parabola through the vertices of the body around, by moving least squares in the plane of the skin.
const normals = new Map<number, V3>()
for (const q of bodyPolys) q.forEach((v, k) => {
  const p = at(mean, v), a = sub(at(mean, q[(k + 1) % q.length]), p), b = sub(at(mean, q[(k + q.length - 1) % q.length]), p), n = cross(a, b)
  const more = scale(normalize(n), Math.atan2(Math.hypot(...n), dot(a, b))), sum = normals.get(v) ?? [0, 0, 0]
  normals.set(v, [sum[0] + more[0], sum[1] + more[1], sum[2] + more[2]])
})
for (const [v, n] of normals) normals.set(v, normalize(n))
const nearNeck = [...bodyAround.keys()].filter((v) => mean[v * 3 + 1] > mean[notch * 3 + 1] - 0.04 && Math.abs(mean[v * 3]) < 0.13)

function stencil(q: V3): { ids: number[]; shares: number[] } {
  const hit = onSkin(q), corners = patch[hit.triangle].map((v) => normals.get(v)!)
  const up = normalize([0, 1, 2].map((k) => corners.reduce((sum, n, i) => sum + hit.shares[i] * n[k], 0)) as V3)
  const across = normalize(cross(Math.abs(up[1]) < 0.8 ? [0, 1, 0] : [0, 0, 1], up)), along = cross(up, across)
  const all = nearNeck.map((v) => ({ v, d: Math.hypot(...sub(at(mean, v), q)) })).filter(({ v }) => dot(normals.get(v)!, up) > 0.3).sort((a, b) => a.d - b.d)
  const reach = all[8].d * 0.62, use = all.filter((a) => a.d < 2.9 * reach).slice(0, 26)
  const rows = use.map(({ v }) => { const d = scale(sub(at(mean, v), q), 1 / reach), a = dot(d, across), b = dot(d, along); return [1, a, b, a * a, a * b, b * b] })
  const weight = use.map(({ d }) => Math.exp(-((d / reach) ** 2)))
  const m = Array.from({ length: 6 }, (_, i) => [...Array.from({ length: 6 }, (_, j) => rows.reduce((sum, r, k) => sum + weight[k] * r[i] * r[j], 0) + (i === j ? 1e-9 : 0)), i ? 0 : 1])
  for (let i = 0; i < 6; i++) {
    let best = i
    for (let r = i + 1; r < 6; r++) if (Math.abs(m[r][i]) > Math.abs(m[best][i])) best = r
    ;[m[i], m[best]] = [m[best], m[i]]
    for (let r = 0; r < 6; r++) if (r !== i) { const f = m[r][i] / m[i][i]; for (let c = i; c < 7; c++) m[r][c] -= f * m[i][c] }
  }
  const c = m.map((r, i) => r[6] / r[i]), found = use.map(({ v }, k) => ({ v, share: weight[k] * rows[k].reduce((sum, x, i) => sum + x * c[i], 0) })).filter((u) => Math.abs(u.share) > 5e-4)
  const sum = found.reduce((s, u) => s + u.share, 0)
  return { ids: found.map((u) => u.v), shares: found.map((u) => u.share / sum) }
}
const stencils = neck.map((v) => stencil(spot(v)))

// The strip between the cut and the lowest ring: numbers below the length of the cut are places in it, the rest are places in the ring.
const strip: number[] = [], low = shareOfRing(cut.map((v) => at(mean, v))), high = shareOfRing(bottom.map(spot))
for (let i = 0, j = 0; i < cut.length || j < bottom.length;) {
  const a = i % cut.length, b = cut.length + (j % bottom.length)
  if (j >= bottom.length || (i < cut.length && low[i] + low[i + 1] < high[j] + high[j + 1])) strip.push(a, (i + 1) % cut.length, b), i++
  else strip.push(a, cut.length + ((j + 1) % bottom.length), b), j++
}

// Everything of the body above the cut is hidden: what hangs together with the crown, and the eyes and teeth inside.
const isCut = new Set(cut), next = new Map<number, Set<number>>()
for (let i = 0; i < body.indices.length; i++) {
  const a = body.indices[i], b = body.indices[i % 3 === 2 ? i - 2 : i + 1]
  ;(next.get(a) ?? next.set(a, new Set()).get(a)!).add(b)
  ;(next.get(b) ?? next.set(b, new Set()).get(b)!).add(a)
}
const gone = new Set([[...next.keys()].reduce((a, b) => (mean[a * 3 + 1] > mean[b * 3 + 1] ? a : b))])
for (const v of gone) for (const w of next.get(v)!) if (!isCut.has(w)) gone.add(w)
const reachable = new Set(cut)
for (const v of reachable) for (const w of next.get(v)!) reachable.add(w)
const hidden = Uint8Array.from(body.mark, (_, t) => [0, 1, 2].some((k) => { const v = body.indices[t * 3 + k]; return gone.has(v) || (!reachable.has(v) && mean[v * 3 + 1] > mean[cut[0] * 3 + 1]) }) ? 1 : 0)

const tables = {
  cut: { data: Uint16Array.from(cut), shape: [cut.length] },
  rings: { data: Uint16Array.from(bodyRings.flat()), shape: bodyRings.map((r) => r.length) },
  hidden: { data: hidden, shape: [hidden.length] },
  keep: { data: keep, shape: [VERTICES] },
  bottom: { data: Uint16Array.from(bottom), shape: [bottom.length] },
  strip: { data: Uint16Array.from(strip), shape: [strip.length / 3, 3] },
  neck: { data: Uint16Array.from(neck), shape: [neck.length] },
  rule: { data: Float32Array.from(neck, (v) => rule[v]), shape: [neck.length] },
  uses: { data: Uint8Array.from(stencils, (s) => s.ids.length), shape: [neck.length] },
  ids: { data: Uint16Array.from(stencils.flatMap((s) => s.ids)), shape: [stencils.reduce((n, s) => n + s.ids.length, 0)] },
  shares: small([Float32Array.from(stencils.flatMap((s) => s.shares))], 16, [stencils.reduce((n, s) => n + s.ids.length, 0)]),
}
const bytes = gzipSync(pack(tables), { level: 9 })
bytes[9] = 255 // the system that packed it does not matter
mkdirSync('src/person/data', { recursive: true })
writeFileSync('src/person/data/neck-1.bin', bytes)
console.log(`cut ${cut.length}, ring ${bottom.length}, neck ${neck.length}, strip ${strip.length / 3}, body rings ${bodyRings.length}, body triangles hidden ${hidden.reduce((a, b) => a + b, 0)} of ${hidden.length}, kB ${(bytes.length / 1000).toFixed(0)}`)
