/** Hands and forearms against the dressed thighs in a crouch, millimetres: node tools/base-movimento/lap.ts [people] [step in seconds] [sheet.png]
 *  SPORT=1 dresses them in shorts. Depth is measured on the skin and cloth of the page, not on the tubes the movement goes by: how far the deepest
 *  point of a hand and of a forearm is under the surface of the legs, and how far the nearest one of the palm is over it.
 *  WORN=1 tells the movement how high the cloth lies, as the clothes will: `profile` is how that is measured. */
import { dress, PEOPLE } from '../clothes/clay.ts'
import { fold } from '../../src/body/folds.ts'
import { skin, skinMatrices, type World } from '../../src/body/pose.ts'
import { relax, relaxed } from '../../src/body/relax.ts'
import { BONES, bone } from '../../src/body/skeleton.ts'
import { wearing } from '../../src/clothes/outfit.ts'
import { moves } from '../../src/motion/analyse.ts'
import { createRig } from '../../src/motion/solver.ts'
import { vertexNormals } from '../../src/person/part.ts'
import { writePng } from '../preview/png.ts'
import { render, type Picture } from '../preview/raster.ts'
import { sheet } from '../preview/sheet.ts'
import { clay, FOLDS } from '../preview/subjects/learned.ts'

export function lap(who: string) {
  const d = dress(PEOPLE[who] ?? who), { f } = d, J = f.joined, n = J.positions.length / 3, live = new Float32Array(n * 3), area = relaxed(J.positions, J.indices, f.rest, f.body.scale), fit = wearing(d, J)
  const top = Array.from({ length: n }, (_, v) => { let k = 0; for (let i = 1; i < 4; i++) if (J.skinWeight[v * 4 + i] > J.skinWeight[v * 4 + k]) k = i; return BONES[J.skinIndex[v * 4 + k]] })
  const arms = { l: { hand: [] as number[], arm: [] as number[] }, r: { hand: [] as number[], arm: [] as number[] } }
  top.forEach((name, v) => { const s = name.endsWith('_l') ? 'l' : name.endsWith('_r') ? 'r' : undefined; if (!s) return; if (/^(hand|thumb|index|middle|ring|pinky)/.test(name)) arms[s].hand.push(v); else if (name.startsWith('lowerarm')) arms[s].arm.push(v) })
  // skin that no cloth hides, of the legs
  const seen = new Set<number>(); d.hidden.forEach((h, t) => { if (!h) for (let k = 0; k < 3; k++) { const v = J.indices[t * 3 + k]; if (/^(thigh|calf)/.test(top[v])) seen.add(v) } })
  const thirds = (of: ArrayLike<number>) => Array.from({ length: of.length / 3 }, (_, t) => [of[t * 3], of[t * 3 + 1], of[t * 3 + 2]]), limbs = thirds(J.indices).filter((t, i) => !d.hidden[i] && t.every((v) => seen.has(v))), outer = thirds(d.trousers.indices).filter((t) => t.every((v) => v < d.trousers.outer))
  const legs = [...seen], tips = { l: {} as Record<string, number[]>, r: {} as Record<string, number[]> }
  top.forEach((name, v) => { const q = /^(index|middle|ring|pinky)_03_(l|r)$/.exec(name); if (q) (tips[q[2] as 'l' | 'r'][q[1]] ??= []).push(v) })
  return { f, arms, at(world: World) {
    const m = skinMatrices(f.rest, world)
    fold(FOLDS, world, f.body.scale, live)
    relax(area, J.positions, J.skinIndex, J.skinWeight, m, live)
    const bare = skin(J.positions.map((v, i) => v + live[i]), J.skinIndex, J.skinWeight, m), over = vertexNormals(bare, J.indices), { trousers, shirt } = fit(bare, over, live, m, world), cloth = vertexNormals(trousers, d.trousers.indices)
    const points: number[][] = legs.map((v) => [bare[v * 3], bare[v * 3 + 1], bare[v * 3 + 2], over[v * 3], over[v * 3 + 1], over[v * 3 + 2]])
    for (let v = 0; v < d.trousers.outer; v++) points.push([trousers[v * 3], trousers[v * 3 + 1], trousers[v * 3 + 2], cloth[v * 3], cloth[v * 3 + 1], cloth[v * 3 + 2]])
    /** over the surface of the legs, metres: negative inside */
    const height = (v: number) => { let best = 0.0081, h = Infinity; const [x, y, z] = [bare[v * 3], bare[v * 3 + 1], bare[v * 3 + 2]]; for (const q of points) { const a = x - q[0], b = y - q[1], c = z - q[2], far = a * a + b * b + c * c; if (far < best) (best = far), (h = a * q[3] + b * q[4] + c * q[5]) } const away = Math.sqrt(best)
      // beside the edge of a waistband or a leg there is no inside
      return h === Infinity ? h : h < -0.75 * away ? -away : Math.max(h, h < 0 ? 0 : h) }
    /** from the line from hip joint to knee joint, straight above it, how far it is to whatever lies on top, cloth or skin: at 0.8, 0.9, 1 and 1.1 of the way to the knee, the highest that a palm there would meet */
    const profile = (side: 'l' | 'r') => {
      const h = world.position[bone(`thigh_${side}`)], to = world.position[bone(`calf_${side}`)].map((v, k) => v - h[k]), long = Math.hypot(...to), line = to.map((v) => v / long), up = line.map((v, k) => (k === 1 ? 1 : 0) - v * line[1]), n = Math.hypot(...up), wide = [up[1] * line[2] - up[2] * line[1], up[2] * line[0] - up[0] * line[2], up[0] * line[1] - up[1] * line[0]].map((v) => v / n)
      const rays = [-0.25, 0, 0.25].map((slant) => { const w = Math.hypot(1, slant); return up.map((v, k) => (v / n + wide[k] * slant) / w) }), high = rays.map((q) => (q[0] * up[0] + q[1] * up[1] + q[2] * up[2]) / n)
      const far = (from: number[], out: number[], p: Float32Array, [a, b, c]: number[]) => {
        // where the ray meets a triangle, or nothing
        const e = [0, 1, 2].map((k) => p[b * 3 + k] - p[a * 3 + k]), f = [0, 1, 2].map((k) => p[c * 3 + k] - p[a * 3 + k]), t = [0, 1, 2].map((k) => from[k] - p[a * 3 + k]), cross = (u: number[], v: number[]) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], dot = (u: number[], v: number[]) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2]
        const x = cross(out, f), size = dot(e, x), y = cross(t, e), u = dot(t, x) / size, v = dot(out, y) / size, r = dot(f, y) / size
        return u >= 0 && v >= 0 && u + v <= 1 && r > 0 && r < 0.2 ? r : 0
      }
      return [0.8, 0.9, 1, 1.1].map((u) => Math.max(...[-0.024, 0, 0.024].flatMap((near) => rays.map((out, i) => { const from = h.map((v, k) => v + to[k] * (u + near)); return high[i] * Math.max(...limbs.map((t) => far(from, out, bare, t)), ...outer.map((t) => far(from, out, trousers, t))) })))) as [number, number, number, number]
    }
    /** how far the forearm and the hand of somebody upright are outside shirt and trousers, at every 2.5 cm down from the elbow: the least of it, metres, negative inside */
    const beside = (side: 'l' | 'r') => {
      const sign = side === 'l' ? 1 : -1, elbow = world.position[bone(`lowerarm_${side}`)][1], mine: number[][] = [], outside: number[][] = [], put = (to: number[][], p: Float32Array, v: number) => to.push([p[v * 3] * sign, p[v * 3 + 1], p[v * 3 + 2]])
      for (const v of [...arms[side].arm, ...arms[side].hand]) put(mine, bare, v)
      for (let v = 0; v < d.shirt.outer; v++) if (d.shirt.arm[v] < 0.1) put(outside, shirt, v)
      for (let v = 0; v < d.trousers.outer; v++) put(outside, trousers, v)
      let least = Infinity
      for (let y = elbow; ; y -= 0.025) {
        const near = mine.filter((p) => Math.abs(p[1] - y) < 0.0125)
        if (!near.length) return least
        // each against the cloth right beside it: a finger that lies round the front of a thigh is not in its side
        const level = outside.filter((p) => Math.abs(p[1] - y) < 0.0125)
        for (const p of near) least = Math.min(least, p[0] - Math.max(-1, ...level.filter((q) => Math.abs(q[2] - p[2]) < 0.012).map((q) => q[0])))
      }
    }
    const least = (vs: number[]) => Math.min(...vs.filter((_, i) => i % 3 === 0).map(height))
    return { l: { hand: least(arms.l.hand), arm: least(arms.l.arm) }, r: { hand: least(arms.r.hand), arm: least(arms.r.arm) }, profile, beside, tips: { l: Object.values(tips.l).map((vs) => Math.min(...vs.map(height))), r: Object.values(tips.r).map((vs) => Math.min(...vs.map(height))) }, bare, shirt, trousers, height, dressed: d }
  } }
}
/** from the front, half aside and from the side */
export function pictures(q: ReturnType<ReturnType<typeof lap>['at']>, world: World, span = 0.75, up = 0.06): Picture[] {
  const { dressed: d } = q, hide = new Set<string>(), all = clay(q.bare), at = (['calf_l', 'calf_r'] as const).map((n) => world.position[bone(n)]), hips = world.position[bone('pelvis')], target = [0, 1, 2].map((k) => (at[0][k] + at[1][k]) / 4 + hips[k] / 2 + (k === 1 ? up : 0)) as [number, number, number]
  d.hidden.forEach((h, t) => h && hide.add(d.f.joined.indices.subarray(t * 3, t * 3 + 3).join()))
  for (const m of all) { const keep: number[] = []; for (let t = 0; t < m.indices.length; t += 3) if (!hide.has(m.indices.subarray(t, t + 3).join())) keep.push(...m.indices.subarray(t, t + 3)); m.indices = Uint32Array.from(keep); m.colors = Float32Array.from(m.positions, (_, i) => [0.52, 0.47, 0.43][i % 3]) }
  const worn = [[q.shirt, d.shirt, 0.5], [q.trousers, d.trousers, 0]] as const
  for (const [positions, g, grey] of worn) all.push({ positions, normals: vertexNormals(positions, g.indices), indices: g.indices, colors: Float32Array.from(positions, (_, i) => grey || [0.2, 0.23, 0.3][i % 3]), edges: new Uint32Array() })
  return [0, 45, 90].map((azimuth) => render(all, { azimuth, elevation: 12, span, target }, { width: 420, height: 420 }))
}
/** what the clothes will say of this body, from its first moment down */
export function worn(body: ReturnType<typeof lap>) {
  const m = moves(createRig(body.f.measures), body.f.person)
  void m.command({ action: 'crouch', depth: 1 })
  for (let i = 0; i < 150; i++) m.advance(1 / 60)
  return body.at(m.current.world).profile('l')
}
const rows: Picture[][] = [], file = process.argv[4]
if (process.argv[1].endsWith('lap.ts')) for (const who of (process.argv[2] ?? 'lean,average,heavy').split(',')) {
  const body = lap(who), every = Number(process.argv[3] ?? 0.4), m = moves(createRig(body.f.measures), body.f.person), mm = (v: number) => (v === Infinity ? '  far' : (v * 1000).toFixed(0).padStart(5))
  if (process.env.WORN) m.wear({ lap: worn(body) })
  console.log(`${who}${process.env.SPORT ? ' in shorts' : ''}: seconds, hips; left hand, forearm; right hand, forearm: millimetres over the legs`)
  for (let i = 0; i < 7.5 * 60; i++) {
    if (i === 30) void m.command({ action: 'crouch', depth: 1 })
    if (i === 270) void m.command({ action: 'stop' })
    const { world } = m.advance(1 / 60)
    if (i < 30 || i % Math.round(every * 60)) continue
    const q = body.at(world)
    if (Math.min(q.l.hand, q.l.arm, q.r.hand, q.r.arm) < Infinity) console.log((i / 60 - 0.5).toFixed(2), world.position[bone('pelvis')][1].toFixed(2), mm(q.l.hand), mm(q.l.arm), mm(q.r.hand), mm(q.r.arm), ' tips', q.tips.l.map(mm).join(''), ' |', q.tips.r.map(mm).join(''))
    if (file) rows.push(pictures(q, world))
  }
}
if (rows.length) { const s = sheet(rows); writePng(file, s.width, s.height, s.rgb) }
