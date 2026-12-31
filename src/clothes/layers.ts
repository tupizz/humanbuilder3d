/** What each layer covers is decided once on the reference body, before any skin or fabric is sent to the renderer. */
import { SHOE_VERTICES } from '../body/shoe.ts'
import { cut, rings, whole, type Pattern } from './cut.ts'
import { at, sew, smooth, under, type Body } from './drape.ts'
import { footwear, type Layer } from './footwear.ts'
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
  const covered = (v: number) => v >= first ? style.shoe !== 'plain' : p[v * 3 + 1] < (sock ? top : boot ? shaft - 0.025 : 0)
  const hidden = Uint8Array.from({ length: indices.length / 3 }, (_, t) => +(covered(indices[3 * t]) && covered(indices[3 * t + 1]) && covered(indices[3 * t + 2])))
  return { style, sock: pattern, hidden }
}

function stockings(pattern: Pattern, body: Body): Layer {
  const { skin, normal } = under(pattern, body.joined)
  const edge = rings(pattern.corners).sort((a, b) => skin[b[0] * 3 + 1] - skin[a[0] * 3 + 1]).slice(0, 2)
  const end = new Set(edge.flat()), n = skin.length / 3, hold = new Float32Array(n).fill(1)
  const top = edge.flat().reduce((s, v) => s + skin[v * 3 + 1], 0) / end.size
  const goal = skin.map((p, i) => {
    const y = skin[i - i % 3 + 1]
    const ease = 0.0022 + smooth(top - 0.028, top - 0.02, y) * 0.0017
    return i % 3 === 1 && end.has((i / 3) | 0) ? top : p + normal[i] * ease
  })
  const g = sew(pattern, body, goal, hold, skin, normal, edge.map((ring) => ({ ring, rows: [[0, 0.004]], seamed: true })), new Uint8Array(n), (b) => b)
  const trim = Float32Array.from(g.positions, (_, i) => i % 3 === 0 ? 1 : i % 3 === 1 ? 0 : g.fromEdge[(i / 3) | 0])
  const outer = g.indices.subarray(0, g.outerIndices)
  return { slot: 'socks', positions: g.positions, skinIndex: g.skinIndex, skinWeight: g.skinWeight, lists: [g.indices, outer, outer], trim, from: g.from }
}

export function dressLayers({ sock, style }: Layers, body: Body): Layer[] {
  const out: Layer[] = []
  if (sock) out.push(stockings(sock, body))
  if (style.shoe !== 'plain') out.push(footwear(body.joined, body.rest, style.shoe === 'boot', style.short))
  return out
}
