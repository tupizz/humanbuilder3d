// Offline: takes vertices off a net until few triangles are left, looking at many people at once. A vertex only ever moves onto a
// neighbour, so what stays is a list of places that everybody has. Chains (lips, lids, rims) only get thinner along themselves.
export interface Job {
  tri: number[][]; count: number
  /** the same vertices on several people */
  shapes: Float32Array[]
  weight: Float64Array
  chains: [number, number][]
  chainWeight: number
  keep: Set<number>
  /** collapses that go together: u -> v also does twin(u) -> twin(v) */
  target: number
  slim?: number
  /** no edge gets longer than this on the first shape, meters */
  long?: number
  turn?: number
}
export function reduce({ tri, count, shapes, weight, chains, chainWeight, keep, target, slim = 0.03, turn = 0.15, long = Infinity }: Job) {
  const S = shapes.length, Q = new Float64Array(count * S * 10), faces = tri.map((t) => [...t]), alive = faces.map(() => true)
  const at: Set<number>[] = Array.from({ length: count }, () => new Set())
  faces.forEach((f, i) => f.forEach((v) => at[v].add(i)))
  const chain: Map<number, Set<number>> = new Map(), link = (a: number, b: number) => { (chain.get(a) ?? chain.set(a, new Set()).get(a)!).add(b); (chain.get(b) ?? chain.set(b, new Set()).get(b)!).add(a) }
  for (const [a, b] of chains) link(a, b)
  const normal = (p: Float32Array, a: number, b: number, c: number) => {
    const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2], vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2]
    return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
  }
  const plane = (o: number, x: number, y: number, z: number, d: number, w: number) => { Q[o] += w * x * x; Q[o + 1] += w * x * y; Q[o + 2] += w * x * z; Q[o + 3] += w * x * d; Q[o + 4] += w * y * y; Q[o + 5] += w * y * z; Q[o + 6] += w * y * d; Q[o + 7] += w * z * z; Q[o + 8] += w * z * d; Q[o + 9] += w * d * d }
  const ref = shapes.map((p) => { const n = new Float32Array(count * 3); for (const [a, b, c] of tri) { const m = normal(p, a, b, c); for (const v of [a, b, c]) for (let k = 0; k < 3; k++) n[v * 3 + k] += m[k] } return n })
  shapes.forEach((p, s) => {
    for (const [a, b, c] of tri) { const n = normal(p, a, b, c), l = Math.hypot(...n); if (l < 1e-14) continue
      const [x, y, z] = n.map((v) => v / l), d = -(x * p[a * 3] + y * p[a * 3 + 1] + z * p[a * 3 + 2])
      for (const v of [a, b, c]) plane((v * S + s) * 10, x, y, z, d, (l / 6) * weight[v]) }
    // a chain also holds its own line, from both sides
    for (const [a, b] of chains) { const e = [0, 1, 2].map((k) => p[b * 3 + k] - p[a * 3 + k]), l = Math.hypot(...e) || 1, u = e.map((v) => v / l), r = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
      let x = [u[1] * r[2] - u[2] * r[1], u[2] * r[0] - u[0] * r[2], u[0] * r[1] - u[1] * r[0]]; const lx = Math.hypot(...x); x = x.map((v) => v / lx); const y = [u[1] * x[2] - u[2] * x[1], u[2] * x[0] - u[0] * x[2], u[0] * x[1] - u[1] * x[0]]
      for (const n of [x, y]) { const d = -(n[0] * p[a * 3] + n[1] * p[a * 3 + 1] + n[2] * p[a * 3 + 2]); for (const v of [a, b]) plane((v * S + s) * 10, n[0], n[1], n[2], d, l * l * chainWeight * weight[v]) } }
  })
  const cost = (u: number, v: number) => { let sum = 0
    for (let s = 0; s < S; s++) { const p = shapes[s], x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2]
      let e = 0; for (const w of [u, v]) { const o = (w * S + s) * 10; e += Q[o] * x * x + 2 * Q[o + 1] * x * y + 2 * Q[o + 2] * x * z + 2 * Q[o + 3] * x + Q[o + 4] * y * y + 2 * Q[o + 5] * y * z + 2 * Q[o + 6] * y + Q[o + 7] * z * z + 2 * Q[o + 8] * z + Q[o + 9] }
      const d = (p[u * 3] - x) ** 2 + (p[u * 3 + 1] - y) ** 2 + (p[u * 3 + 2] - z) ** 2; sum += Math.max(0, e) + 1e-7 * d * weight[u] }
    return sum / S }
  // a heap of [cost, from, to, stamp]
  const heap: [number, number, number, number][] = [], stamp = new Uint32Array(count), dead = new Uint8Array(count)
  const push = (e: [number, number, number, number]) => { let i = heap.push(e) - 1; while (i) { const q = (i - 1) >> 1; if (heap[q][0] <= heap[i][0]) break; [heap[q], heap[i]] = [heap[i], heap[q]]; i = q } }
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c } } return top }
  const around = (v: number) => { const n = new Set<number>(); for (const f of at[v]) for (const w of faces[f]) if (w !== v) n.add(w); return n }
  const may = (u: number, v: number) => !keep.has(u) && (!chain.has(u) || (chain.get(u)!.has(v) && chain.get(u)!.size === 2))
  const offer = (v: number) => { for (const w of around(v)) { if (may(v, w)) push([cost(v, w), v, w, stamp[v] * 65536 + (stamp[w] & 65535)]); if (may(w, v)) push([cost(w, v), w, v, stamp[w] * 65536 + (stamp[v] & 65535)]) } }
  // open edges are chains of their own
  { const use = new Map<string, [number, number, number]>(); for (const f of faces) for (let k = 0; k < 3; k++) { const a = f[k], b = f[(k + 1) % 3], key = a < b ? `${a},${b}` : `${b},${a}`, h = use.get(key); if (h) h[2]++; else use.set(key, [a, b, 1]) } for (const [a, b, n] of use.values()) if (n === 1) link(a, b) }
  for (let v = 0; v < count; v++) if (at[v].size) for (const w of around(v)) if (may(v, w)) push([cost(v, w), v, w, 0])
  let left = faces.length; const onto = new Int32Array(count).map((_, i) => i), refused = new Map<string, number>(), say = (w: string) => (refused.set(w, (refused.get(w) ?? 0) + 1), false)
  const fits = (u: number, v: number) => {
    const a = around(u), b = around(v); let common = 0; for (const w of a) if (b.has(w)) common++
    const shared = [...at[u]].filter((f) => faces[f].includes(v)); if (common !== shared.length) return say('link')
    if (chain.has(u) && chain.get(u)!.size === 2) { const other = [...chain.get(u)!].find((w) => w !== v)!; if (chain.get(v)?.has(other)) return say('chain') }
    for (const f of at[u]) { if (faces[f].includes(v)) continue
      const [i, j, k] = faces[f].map((w) => (w === u ? v : w)), [i0, j0, k0] = faces[f]
      for (let s = 0; s < S; s++) { const p = shapes[s], n = normal(p, i, j, k), o = normal(p, i0, j0, k0), l = Math.hypot(...n), lo = Math.hypot(...o), r = ref[s]
        if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < turn * l * lo) return say('turn')
        let m = 0, lm = 0; for (let c = 0; c < 3; c++) { const q = r[i * 3 + c] / (Math.hypot(r[i * 3], r[i * 3 + 1], r[i * 3 + 2]) || 1) + r[j * 3 + c] / (Math.hypot(r[j * 3], r[j * 3 + 1], r[j * 3 + 2]) || 1) + r[k * 3 + c] / (Math.hypot(r[k * 3], r[k * 3 + 1], r[k * 3 + 2]) || 1); m += q * n[c]; lm += q * q }
        if (m < turn * l * Math.sqrt(lm)) return say('away')
        const e = [[i, j], [j, k], [k, i]].reduce((q, [x, y]) => q + (p[x * 3] - p[y * 3]) ** 2 + (p[x * 3 + 1] - p[y * 3 + 1]) ** 2 + (p[x * 3 + 2] - p[y * 3 + 2]) ** 2, 0)
        if (l < slim * e) return say('slim')
        if (!s) for (const w of [i, j, k]) if (w !== v && Math.hypot(p[w * 3] - p[v * 3], p[w * 3 + 1] - p[v * 3 + 1], p[w * 3 + 2] - p[v * 3 + 2]) > long) return say('long') } }
    return true
  }
  while (left > target && heap.length) {
    const [, u, v, st] = pop(); if (dead[u] || dead[v] || st !== stamp[u] * 65536 + (stamp[v] & 65535) || !may(u, v)) continue
    if (!fits(u, v)) continue
    for (const f of [...at[u]]) { if (faces[f].includes(v)) { alive[f] = false; left--; for (const w of faces[f]) at[w].delete(f) } else { faces[f] = faces[f].map((w) => (w === u ? v : w)); at[v].add(f) } }
    at[u].clear(); dead[u] = 1; onto[u] = v
    for (let i = 0; i < S * 10; i++) Q[v * S * 10 + i] += Q[u * S * 10 + i]
    if (chain.has(u)) { const others = [...chain.get(u)!]; chain.delete(u); for (const w of others) { chain.get(w)?.delete(u); if (w !== v && others.includes(v)) link(w, v) } }
    stamp[v]++; offer(v); for (const w of around(v)) { stamp[w]++; offer(w) }
  }
  return { onto, tri: faces.filter((_, i) => alive[i]), kept: faces.map((_, i) => i).filter((i) => alive[i]), left, refused: Object.fromEntries(refused) }
}
