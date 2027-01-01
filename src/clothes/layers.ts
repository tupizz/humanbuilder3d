/** Sock cuts are shared. A boot worn against bare skin covers a different part of each shin. */
import { LAST_SHAPE, level, SHOE_VERTICES } from '../body/shoe.ts'
import type { Vec3 } from '../person/vec.ts'
import { cut, rings, whole, type Pattern } from './cut.ts'
import { at, sew, smooth, under, type Body } from './drape.ts'
import { fair, spaceEvenly } from './edges.ts'
import { footwear, shaftHeight, upperRows, type Layer } from './footwear.ts'
import type { Style } from './style.ts'

export interface Layers {
  style: Style
  sock?: Pattern
  hidden: Uint8Array
}

export function layers({ joined, rest }: Body, style: Style): Layers {
  const { positions: p, indices } = joined, first = p.length / 3 - 2 * SHOE_VERTICES
  const ankle = rest[at('foot_l')][1], knee = rest[at('calf_l')][1]
  const boot = style.shoe === 'boot', shaft = ankle + (style.short ? 0.11 : 0.054)
  const top = style.sock === 'high' && style.short ? knee - 0.067 : ankle + (style.sock === 'high' ? 0.094 : 0.061)
  // Only the part which a raised trouser leg can reveal needs a net.
  const sock = style.sock && (!boot || (style.short && style.sock === 'high'))
  const from = (v: number) => boot ? shaft - 0.032 : ankle - 0.018 + p[v * 3 + 2] * 0.1
  let pattern: Pattern | undefined
  if (sock) {
    const region = whole(indices, (a, b, c) => [a, b, c].every((v) => v < first && p[v * 3 + 1] < top + 0.1))
    const hose = cut(region, (a) => a.reduce((s, [v, w]) => s + w * (p[v * 3 + 1] - from(v)), 0))
    pattern = cut(hose, (a) => top - a.reduce((s, [v, w]) => s + w * p[v * 3 + 1], 0))
  }
  // On the far shin, shortening the skin at a low cuff can lift the
  // cut edge above the sock. Keep the ankle row under the knit.
  const overlap = style.short && style.sock === 'low' ? 0.055 : 0.009
  const covered = (v: number) => v >= first ? style.shoe !== 'plain' : p[v * 3 + 1] < (sock ? top - overlap : boot && !style.short ? shaft - 0.008 : 0)
  const hidden = Uint8Array.from({ length: indices.length / 3 }, (_, t) => +(covered(indices[3 * t]) && covered(indices[3 * t + 1]) && covered(indices[3 * t + 2])))
  return { style, sock: pattern, hidden }
}

export function layerMask({ style, sock, hidden }: Layers, { joined, rest }: Body) {
  if (style.shoe !== 'boot' || !style.short || sock) return hidden
  const { positions, indices } = joined
  const left = shaftHeight(positions, rest, 1, true) - 0.015
  const right = shaftHeight(positions, rest, -1, true) - 0.015
  const inside = (v: number) => positions[v * 3 + 1] < (positions[v * 3] > 0 ? left : right)
  return hidden.map((h, t) => h || +(inside(indices[3 * t]) && inside(indices[3 * t + 1]) && inside(indices[3 * t + 2])))
}

function stockings(pattern: Pattern, body: Body, style: Style): Layer {
  const { skin, normal } = under(pattern, body.joined)
  // Collapse maps reuse vertex numbers. Keep the two hems in the same order even if one knee is higher.
  const loops = rings(pattern.corners).sort((a, b) => skin[b[0] * 3 + 1] - skin[a[0] * 3 + 1])
  const edge = loops.slice(0, 2).sort((a, b) => a[0] - b[0])
  const end = new Set(edge.flat()), n = skin.length / 3, hold = new Float32Array(n).fill(1)
  const top = edge.flat().reduce((s, v) => s + skin[v * 3 + 1], 0) / end.size
  const { ring, collar } = LAST_SHAPE, p = body.joined.positions, boot = style.shoe === 'boot'
  const feet = [0, 1].map((f) => {
    const base = p.length / 3 - (2 - f) * SHOE_VERTICES + collar * ring
    const lip = Array.from({ length: ring }, (_, i) => p.slice((base + i) * 3, (base + i + 1) * 3))
    const floor = level(lip.map(([x, y, z]) => [x, y, z]))
    return { floor, center: body.rest[at(f ? 'foot_r' : 'foot_l')] }
  })
  const goal = skin.map((p, i) => {
    const k = i % 3, y = skin[i - k + 1], { center, floor } = feet[+(skin[i - k] < 0)]
    const lip = boot ? center[1] + 0.11 : floor(skin[i - k + 2]) + (style.shoe === 'trainer' ? 0.012 : 0)
    const tuck = smooth(lip + 0.029, lip - 0.018, y) * smooth(top - 0.03, top - 0.054, y)
    const ease = 0.0038 + smooth(top - 0.043, top - 0.02, y) * 0.0036
    if (k === 1) return end.has((i / 3) | 0) ? top : Math.min(y + normal[i] * ease, top - 0.0002)
    return p + normal[i] * ease + tuck * (center[k] - p) * (style.shoe === 'plain' ? 0.25 : 0.17)
  })
  // Knit follows the outline of the calf. It bridges the hollows either side of
  // the ankle bone. Average the radius along the leg without moving a stitch down.
  const tube = goal.slice()
  for (let i = 0; i < goal.length; i += 3) {
    const { center } = feet[+(goal[i] < 0)], x = goal[i] - center[0], z = goal[i + 2] - center[2]
    const radius = Math.hypot(x, z), near = smooth(center[1] + 0.14, center[1] + 0.046, goal[i + 1])
    if (!near || !radius) continue
    let sum = 0, weight = 0
    for (let j = 0; j < goal.length; j += 3) {
      const dy = goal[j + 1] - goal[i + 1]
      if (Math.abs(dy) >= 0.056 || goal[i] * goal[j] < 0) continue
      const a = goal[j] - center[0], b = goal[j + 2] - center[2], r = Math.hypot(a, b)
      const w = smooth(0.67, 1, (a * x + b * z) / (r * radius)) * (1 - (dy / 0.056) ** 2) ** 2
      sum += r * w
      weight += w
    }
    const shift = near * 0.84 * (sum / weight / radius - 1)
    const change = shift * (shift > 0 ? smooth(center[1], center[1] + 0.038, goal[i + 1]) : smooth(top - 0.016, top - 0.041, goal[i + 1]))
    tube[i] += change * x
    tube[i + 2] += change * z
  }
  for (const loop of loops) {
    spaceEvenly(tube, loop, end.has(loop[0]) ? 4 : 12, 0.64)
    for (const span of [0.018, 0.014, 0.011, 0.009]) fair(tube, loop, span)
  }
  // Elastic spreads a local fold across several stitches. Average the skin
  // anchors and bone weights together, including the turned-in row.
  const anchors = pattern.anchors.slice()
  for (const loop of loops) for (const [i, v] of loop.entries()) {
    const shares = new Map<number, number>()
    for (let j = -4; j <= 4; j++) {
      const u = loop[(i + j + loop.length) % loop.length]
      for (const [b, w] of pattern.anchors[u]) shares.set(b, (shares.get(b) ?? 0) + w * (5 - Math.abs(j)) / 25)
    }
    anchors[v] = [...shares]
  }
  const g = sew({ ...pattern, anchors }, body, tube, hold, skin, normal, edge.map((ring) => ({ ring, rows: [[0, 0.004]], seamed: true })), new Uint8Array(n), (b) => b, undefined, [], undefined, true)
  // Roll the cuff inwards in the plane of the opening. A skin normal at the top
  // of a steep calf can point down and make a second visible edge.
  for (let v = g.outer * 3; v < g.positions.length; v += 3) g.positions[v + 1] = top - 0.0004
  // The calf can be well behind the ankle. Centre the ribbing on the
  // actual cuff, then follow the leg towards the foot.
  const trim = new Float32Array(g.positions.length)
  for (const loop of edge) {
    const p = g.positions, side = Math.sign(p[loop[0] * 3]), { center } = feet[+(side < 0)]
    const mean = (k: number) => loop.reduce((sum, v) => sum + p[3 * v + k], 0) / loop.length
    const x = mean(0), z = mean(2)
    for (let i = 0; i < p.length; i += 3) if (side * p[i] > 0) {
      const t = smooth(center[1], top - 0.03, p[i + 1])
      trim[i] = p[i] - (center[0] + t * (x - center[0]))
      trim[i + 1] = p[i + 2] - (center[2] + t * (z - center[2]))
      trim[i + 2] = Math.max(0, top - p[i + 1])
    }
  }
  const outer = g.indices.subarray(0, g.outerIndices)
  return { slot: 'socks', positions: g.positions, skinIndex: g.skinIndex, skinWeight: g.skinWeight, lists: [g.indices, outer, outer], trim, from: g.from }
}

export function dressLayers({ sock, style }: Layers, body: Body): Layer[] {
  const out: Layer[] = []
  if (sock) {
    const reduction = style.shoe === 'boot' ? 'above' : style.sock === 'low' ? 'ankles' : style.short ? 'calves' : 'covered'
    out.push({ ...stockings(sock, body, style), reduction })
  }
  if (style.shoe !== 'plain') out.push(footwear(body.joined, body.rest, style.shoe === 'boot', style.short))
  return out
}

/** The bare ankle must run inside the opening even when a coarse triangle
 * reaches far below the collar. Apply the pressure to the display skin only. */
export function underCollar(p: Float32Array, rest: readonly Vec3[], layer?: Layer, positions = layer?.positions) {
  const { ring, collar } = LAST_SHAPE
  const shoe = layer?.slot === 'shoes', rows = upperRows(!!layer?.boot)
  const sock = layer?.slot === 'socks'
  if (sock && layer.reduction !== 'ankles' && layer.reduction !== 'covered') return
  let top = 0
  if (sock && positions) for (let i = 1; i < positions.length; i += 3) top = Math.max(top, positions[i])
  const feet = [0, 1].map(f => {
    const ankle = rest[at(f ? 'foot_r' : 'foot_l')]
    if (sock) return { ankle, floor: () => top }
    const data = shoe ? positions! : p
    const base = shoe ? f * data.length / 6 + rows - 3 : data.length / 3 - (2 - f) * SHOE_VERTICES + collar * ring
    const floor = level(Array.from({ length: ring }, (_, i) => {
      const v = (base + i * (shoe ? rows : 1)) * 3
      return [data[v], data[v + 1], data[v + 2]]
    }))
    return { ankle, floor }
  })
  const rim: number[] = []
  for (let i = 0; i < p.length - 6 * SHOE_VERTICES; i += 3) {
    const y = p[i + 1]
    if (y > 0.3) continue
    const { ankle, floor } = feet[+(p[i] < 0)]
    const d = floor(p[i + 2]) - y
    if (!layer) {
      // A plain shoe already fits the resting foot. Limit only the live
      // fold against its stiff front and back, leaving the width alone.
      const z = p[i + 2]
      // Only press the instep inside the shoe. The tendon above the
      // back can enter the shoe as the heel lifts on stairs.
      const near = z > 0 ? smooth(0, 0.001, d) : smooth(-0.05, -0.019, d)
      const amount = near * smooth(0.01, 0.029, Math.abs(z))
      if (amount) rim.push(2 * i + 2, z, 0.016 * (1 - amount))
      continue
    }
    // Ease into the visible edge of the knit or trainer. Most of
    // the compression belongs below it, where it cannot leave a step.
    const pressure = layer.boot ? 0.46 * smooth(-0.012, 0.04, d)
      : 0.062 * smooth(-0.03, 0, d) + 0.398 * smooth(0, 0.04, d)
    if (!pressure) continue
    p[i] += (ankle[0] - p[i]) * pressure
    p[i + 2] += (ankle[2] - p[i + 2]) * pressure
  }
  // Each live vertex has three offsets followed by three normals.
  // Clamping works even if the mixer reuses a previous fold.
  if (rim.length) return (live: Float32Array) => {
    for (let j = 0; j < rim.length; j += 3) {
      const i = rim[j], front = rim[j + 1] > 0, slack = rim[j + 2]
      live[i] = front ? Math.min(live[i], slack) : Math.max(live[i], -slack)
    }
  }
}
