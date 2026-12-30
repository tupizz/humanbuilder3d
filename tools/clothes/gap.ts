/**
 * node tools/clothes/gap.ts [people] [poses] : how far the cloth stands off the skin it covers, mm, and skin that comes through.
 * Arm and trunk are measured apart: where a hanging arm presses on the side of the chest both lie in each other, dressed or not.
 */
import { vertexNormals } from '../../src/person/part.ts'
import { ARM, LEG, shareOf, type Garment } from '../../src/clothes/drape.ts'
import { MARK } from '../../src/body/skin.ts'
import { DATA } from '../preview/subjects/learned.ts'
import { dress, PEOPLE } from './clay.ts'
const [who = Object.keys(PEOPLE).join(), poses = 'stand,armsUp,squat,walk0,walk1,walk2,walk3,walk4'] = process.argv.slice(2)
const CELL = 0.03, W = 128
/** Signed distances up to CELL from a surface; `side` keeps to triangles of the same limb. */
function surface(p: Float32Array, idx: ArrayLike<number>, normals: Float32Array, limb: Float32Array) {
  const grid: number[][] = Array.from({ length: W * W }, () => []), key = (x: number, y: number) => ((x + 64) & 127) * W + ((y + 64) & 127)
  for (let t = 0; t < idx.length; t += 3) {
    const xs = [0, 1, 2].map((k) => Math.floor(p[idx[t + k] * 3] / CELL)), ys = [0, 1, 2].map((k) => Math.floor(p[idx[t + k] * 3 + 1] / CELL))
    for (let x = Math.min(...xs); x <= Math.max(...xs); x++) for (let y = Math.min(...ys); y <= Math.max(...ys); y++) grid[key(x, y)].push(t)
  }
  return (q: Float32Array, at: number, arm: number) => {
    const X = q[at], Y = q[at + 1], Z = q[at + 2], cx = Math.floor(X / CELL), cy = Math.floor(Y / CELL)
    let best = CELL * CELL, sign = 1
    for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) for (const t of grid[key(gx, gy)]) {
      const i = idx[t] * 3, j = idx[t + 1] * 3, k = idx[t + 2] * 3
      if (Math.abs(p[i + 2] - Z) > 0.09 || Math.abs(limb[idx[t]] - arm) > 0.5) continue
      const ux = p[j] - p[i], uy = p[j + 1] - p[i + 1], uz = p[j + 2] - p[i + 2], wx = p[k] - p[i], wy = p[k + 1] - p[i + 1], wz = p[k + 2] - p[i + 2], dx = X - p[i], dy = Y - p[i + 1], dz = Z - p[i + 2]
      const uu = ux * ux + uy * uy + uz * uz, ww = wx * wx + wy * wy + wz * wz, uw = ux * wx + uy * wy + uz * wz, du = dx * ux + dy * uy + dz * uz, dw = dx * wx + dy * wy + dz * wz, D = uu * ww - uw * uw || 1e-20
      const take = (s: number, v: number) => {
        const ox = dx - s * ux - v * wx, oy = dy - s * uy - v * wy, oz = dz - s * uz - v * wz, l = ox * ox + oy * oy + oz * oz
        if (l >= best) return
        best = l
        const r = 1 - s - v
        sign = ox * (normals[i] * r + normals[j] * s + normals[k] * v) + oy * (normals[i + 1] * r + normals[j + 1] * s + normals[k + 1] * v) + oz * (normals[i + 2] * r + normals[j + 2] * s + normals[k + 2] * v) < 0 ? -1 : 1
      }
      const s = (ww * du - uw * dw) / D, v = (uu * dw - uw * du) / D
      if (s >= 0 && v >= 0 && s + v <= 1) { take(s, v); continue }
      const c = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x), e = c((uu - uw + dw - du) / (uu - 2 * uw + ww || 1e-20))
      take(c(du / (uu || 1e-20)), 0); take(0, c(dw / (ww || 1e-20))); take(1 - e, e)
    }
    return sign * Math.sqrt(best) * 1000
  }
}
for (const name of who.split(',')) {
  const d = dress(PEOPLE[name] ?? name), bodyArm = shareOf(d.f.joined, ARM), leg = shareOf(d.f.joined, LEG)
  // left and right leg are apart too
  const limb = (v: number) => bodyArm[v] + (leg[v] > 0.5 ? (d.f.joined.positions[v * 3] > 0 ? 3 : 6) : 0)
  const limbs = Float32Array.from(bodyArm, (_, v) => limb(v)), shown = (g: Garment) => { const s = new Set<number>(); DATA.worn.indices.forEach((v, i) => { const t = (i / 3) | 0; if (DATA.worn.mark[t] !== MARK.hidden && !d.shirt.hidden[t] && !d.trousers.hidden[t] && g.under[v]) s.add(v) }); return [...s] }
  const sets = [['shirt', d.shirt, shown(d.shirt)], ['trousers', d.trousers, shown(d.trousers)]] as const
  for (const pose of poses.split(',')) {
    const q = d.pose(pose), normals = vertexNormals(q.bare, DATA.worn.indices), line = [name.padEnd(11), pose.padEnd(8)]
    for (const [label, g, seen] of sets) {
      const cloth = label === 'shirt' ? q.shirt : q.trousers, open = g.indices.subarray(0, g.outerIndices), own = Float32Array.from({ length: g.outer }, (_, v) => limb(g.from.vertex[g.from.start[v]]))
      const toSkin = surface(q.bare, DATA.worn.indices, normals, limbs), gaps = Float64Array.from({ length: g.outer }, (_, v) => toSkin(cloth, v * 3, own[v])).sort()
      const where: string[] = [], toCloth = surface(cloth, open, vertexNormals(cloth, open), own), through = seen.map((v) => { const o = toCloth(q.bare, v * 3, limbs[v]); if (process.env.WHERE && o > 0.5 && o < CELL * 1000 - 0.01) where.push([0, 1, 2].map((k) => d.f.joined.positions[v * 3 + k].toFixed(2)).join('/') + ' ' + o.toFixed(1)); return o }).filter((o) => o > 0.5 && o < CELL * 1000 - 0.01)
      line.push(`| ${label} least ${gaps[0].toFixed(1)} under 4: ${gaps.filter((v) => v < 3.95).length}/${g.outer} skin out ${through.length} ${Math.max(0, ...through).toFixed(1)}${where.length ? ' [' + where.slice(0, 6).join(', ') + ']' : ''}`)
    }
    // trousers that come out of the shirt
    const shirtOpen = d.shirt.indices.subarray(0, d.shirt.outerIndices), none = new Float32Array(d.shirt.outer), over = surface(q.shirt, shirtOpen, vertexNormals(q.shirt, shirtOpen), none)
    let hem = 9; for (let i = 1; i < d.shirt.outer * 3; i += 3) hem = Math.min(hem, d.shirt.positions[i])
    const out = [...new Set(d.worn)].filter((v) => d.trousers.positions[v * 3 + 1] > hem + 0.01).map((v) => over(q.trousers, v * 3, 0)).filter((o) => o > 0.5 && o < CELL * 1000 - 0.01)
    console.log(...line, `| trousers out of shirt ${out.length} ${Math.max(0, ...out).toFixed(1)}`)
  }
}
