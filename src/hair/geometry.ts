// Strands -> camera facing ribbons: what the renderer draws, with how deep each point lies in the hair.
import { smoothstep, type V3 } from '../head/math.ts'
import { bone } from '../body/skeleton.ts'
import type { Measures } from '../person/measure.ts'
import { COVER, Column, isFlat, isRope, repeats, type Strand } from './strand.ts'
import { sheltered, type Spot } from './shelter.ts'
import { hiding } from './hiding.ts'
import type { Field } from './surface.ts'

export interface Ribbons {
  positions: Float32Array
  /** unit, root to tip */
  tangents: Float32Array
  /** way out of the hair, and the strand's own shade */
  mass: Float32Array
  /** signed half width in metres, atlas column, place in the atlas, share of the length */
  hair: Float32Array
  /** hair crossed on the way out: the mean over all directions, how much less towards `mass`, and which share of its shine loose hair has lost here by its age */
  depth: Float32Array
  /** the ropes first, then the stubble; from there on any start of the list is an even choice of the strands */
  indices: Uint32Array
  /** how many of the indices belong to ropes, and to ropes and stubble */
  ropes: number
  stubble: number
  /** where the single hairs begin that follow all locks; the end of the list if they are mixed with them */
  singles: number
  /** only on lashes: lid and place along its edge, so that they can follow a moving lid */
  edge?: Float32Array
  skinIndex: Uint16Array
  skinWeight: Float32Array
}

/** Optical depth at a point: [mean, gradient x, y, z]. */
export type Depth = (x: number, y: number, z: number, out: Float32Array) => void

const CELL = 0.008
const STEPS = 5
const DIRECTIONS = [1, -1].flatMap((s) => [[s, 0, 0], [0, s, 0], [0, 0, s]]).concat([1, -1].flatMap((x) => [1, -1].flatMap((y) => [1, -1].map((z) => [x, y, z].map((v) => v / Math.sqrt(3))))))

/** How much hair stands around each point, from a grid of the area the strands cover. Skin counts as solid. */
export function depthOf(strands: Strand[], field: Field | undefined): Depth {
  if (!strands.length) return (_x, _y, _z, out) => out.fill(0)
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  for (const s of strands) for (let i = 0; i < s.points.length; i++) {
    const v = s.points[i], k = i % 3
    if (v < min[k]) min[k] = v
    if (v > max[k]) max[k] = v
  }
  const pad = CELL * (STEPS + 1)
  const [ox, oy, oz] = min.map((v) => v - pad)
  const [nx, ny, nz] = max.map((v, k) => Math.ceil((v - min[k] + 2 * pad) / CELL) + 1)
  const area = new Float32Array(nx * ny * nz)
  for (const s of strands) {
    // Clipped hair stands on its own roots and hardly shades itself.
    if (s.column === Column.clipped || isFlat(s.column)) continue
    const p = s.points
    const wide = s.width * 2 * COVER[s.column]
    for (let i = 0; i + 5 < p.length; i += 3) {
      const length = Math.hypot(p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2])
      const parts = Math.ceil(length / CELL)
      for (let k = 0; k < parts; k++) {
        const t = (k + 0.5) / parts
        const x = (p[i] + (p[i + 3] - p[i]) * t - ox) / CELL, y = (p[i + 1] + (p[i + 4] - p[i + 1]) * t - oy) / CELL, z = (p[i + 2] + (p[i + 5] - p[i + 2]) * t - oz) / CELL
        area[(x | 0) + nx * ((y | 0) + ny * (z | 0))] += (length * wide) / parts / (CELL * CELL)
      }
    }
  }
  const depth = new Float32Array(area.length * 4)
  // Whether a cell lies in the skin, looked up once: 0 not yet, 1 no, 2 yes.
  const solid = new Uint8Array(area.length)
  for (let k = STEPS; k < nz - STEPS; k++) for (let j = STEPS; j < ny - STEPS; j++) for (let i = STEPS; i < nx - STEPS; i++) {
    const at = i + nx * (j + ny * k)
    if (!(area[at] || area[at + 1] || area[at - 1] || area[at + nx] || area[at - nx] || area[at + nx * ny] || area[at - nx * ny])) continue
    let mean = 0, gx = 0, gy = 0, gz = 0
    for (const [dx, dy, dz] of DIRECTIONS) {
      let through = area[at] * 0.5
      for (let s = 1; s <= STEPS; s++) {
        const x = (i + 0.5 + dx * s) | 0, y = (j + 0.5 + dy * s) | 0, z = (k + 0.5 + dz * s) | 0, cell = x + nx * (y + ny * z)
        through += area[cell]
        if (field && (solid[cell] ||= field.distance(ox + (x + 0.5) * CELL, oy + (y + 0.5) * CELL, oz + (z + 0.5) * CELL) < -0.004 ? 2 : 1) === 2) {
          through += 4
          break
        }
      }
      through = Math.min(through, 6)
      mean += through
      gx += through * dx
      gy += through * dy
      gz += through * dz
    }
    const n = DIRECTIONS.length
    depth[at * 4] = mean / n
    depth[at * 4 + 1] = (3 * gx) / n
    depth[at * 4 + 2] = (3 * gy) / n
    depth[at * 4 + 3] = (3 * gz) / n
  }
  return (x, y, z, out) => {
    const fx = (x - ox) / CELL - 0.5, fy = (y - oy) / CELL - 0.5, fz = (z - oz) / CELL - 0.5
    const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz)
    const tx = fx - i, ty = fy - j, tz = fz - k
    out.fill(0)
    for (let c = 0; c < 8; c++) {
      const a = c & 1, b = (c >> 1) & 1, d = c >> 2
      const w = (a ? tx : 1 - tx) * (b ? ty : 1 - ty) * (d ? tz : 1 - tz)
      const at = (i + a + nx * (j + b + ny * (k + d))) * 4
      for (let m = 0; m < 4; m++) out[m] += depth[at + m] * w
    }
  }
}

/** Head hair follows the head; what hangs below the chin goes over to the neck and the chest. */
export function weightsBelow(measures: Measures, chin: number) {
  const head = bone('head'), neck2 = bone('neck_02'), neck1 = bone('neck_01'), chestBone = bone('spine_03')
  const chest = chin - measures.head.chinY + measures.heights.suprasternale
  return (y: number, index: Uint16Array, weight: Float32Array, at: number) => {
    const t = Math.max(0, Math.min(1, (chin + 0.01 - y) / (chin - chest + 0.05))) * 3
    index[at] = head; index[at + 1] = neck2; index[at + 2] = neck1; index[at + 3] = chestBone
    for (let k = 0; k < 4; k++) weight[at + k] = Math.max(0, 1 - Math.abs(t - k))
  }
}

export interface RibbonOptions {
  centre: V3
  depth: Depth
  weights: ReturnType<typeof weightsBelow>
  /** a strand may be drawn with fewer points as long as it moves less than this, metres, a short single hair less than three times this, a long one less than twice; 0 keeps them all */
  close?: number
  /** single hairs count as much as locks from afar */
  mixed?: boolean
  /** neighbours lie side by side and shine as one */
  sleek?: boolean
  /** falls or is drawn over the head: its outer side is square to the lock, however the hair around it thickens along the way */
  combed?: boolean
  /** hangs past the chin, half of it before the shoulders and half over the head: the light tells the hair that lies outside from the head below it */
  loose?: boolean
  /** share of its shine that hair lying at a place loses, 0..1 */
  dull?: (p: V3) => number
  /** pulled tight: each lock lies at a slightly different angle, as a tangent */
  taut?: number
  /** the first locks of the list cover the whole head by themselves, its fine edge too */
  covers?: boolean
  /** the middle of a head whose hair lies close to it: the first locks of the list are those that hide most of the skin, seen from all around */
  hides?: V3
  /** where the ears are that the hair hangs over: what all of it hides, any start of the list hides too */
  ears?: Spot[]
  /** triangles it may have at most; past that it loses strands and the others grow as much wider */
  most?: number
}

/** The points of a strand that its shape needs: leaving out the others moves it by less than `close`. */
function shaped(p: number[], close: number, turn: number): number[] {
  if (!close) return Array.from({ length: p.length / 3 }, (_, i) => i)
  const kept = [0]
  const split = (a: number, b: number) => {
    const dx = p[b * 3] - p[a * 3], dy = p[b * 3 + 1] - p[a * 3 + 1], dz = p[b * 3 + 2] - p[a * 3 + 2], l = dx * dx + dy * dy + dz * dz || 1
    let far = close * close, at = 0
    for (let i = a + 1; i < b; i++) {
      const x = p[i * 3] - p[a * 3], y = p[i * 3 + 1] - p[a * 3 + 1], z = p[i * 3 + 2] - p[a * 3 + 2]
      const t = Math.max(0, Math.min(1, (x * dx + y * dy + z * dz) / l))
      const d = (x - t * dx) ** 2 + (y - t * dy) ** 2 + (z - t * dz) ** 2
      if (d > far) (far = d), (at = i)
    }
    if (at) split(a, at), split(at, b)
    else kept.push(b)
  }
  if (turn) split(0, turn), split(turn, p.length / 3 - 1)
  else split(0, p.length / 3 - 1)
  return kept
}

/** hair that light crosses at least in a loc, however far it hangs from the others */
const SOLID = 4
/** Locs and twists end round. */
const blunt = (column: number) => column === Column.loc || column === Column.twist

/** Where the atlas starts to thin out, for each lock that ends. */
const WHOLE = [0.72, 0.55, 0.35, 0.35]

/** Puts a point where the hairs of a lock begin to end, so that the atlas can turn there; gives its index, 0 if there is none. */
function parted(s: Strand): number {
  if (!s.ends) return 0
  const p = s.points
  let left = s.ends
  for (let i = p.length - 3; i > 0; i -= 3) {
    const long = Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2], p[i + 2] - p[i - 1])
    if (long > left) {
      const t = left / long, at = [0, 1, 2].map((k) => p[i + k] + (p[i + k - 3] - p[i + k]) * t)
      p.splice(i, 0, ...at)
      return i / 3
    }
    left -= long
  }
  return 0
}

/** share of a lock's rise out of the hair that the light does not see */
const LIES = 0.85
/** hair that light crosses at most on its way to what lies under all other locks */
const LINING = 1.9
/**
 * The depth a point is told is a straight line from the inner side to the outer one, and over the head most of that line is the skull.
 * A lamp from the side would so count half the head as hair, while a lock that hangs before the shoulder counted none at all: beside each other they looked like the hair of two people.
 * This share of the fall is there at once on every side that looks out, and this much hair is left before the outermost. Fitted to the shadow traced from the lamp on six heads: of the light the front gets 1.12 times what the side does, and was told 1.5 times.
 */
const SHELL = 0.8, LEFT = 1.2
/** how far up hair looks where it lies on the top of the head, which is seen along its surface and right as it is */
const CROWN = [0.35, 0.7] as const
/** metres over the middle of the head from which it is right as well: up there runs the band of the shine, which would blink in single pixels if it stood out more */
const TOP = [0.015, 0.06] as const
/**
 * Share of its shine that loose hair loses, and the way from its root over which it does, metres: above the ear it has all of it, at the chin next to none.
 * Before the shoulders it lies at one slant, all of it in the band of the shine, and shining like younger hair it was a grey lock before a dark head.
 * Counted in metres and not as a share of the length, so that the short hair on top of the head keeps what it has.
 */
const AGED = 0.92, AGES = [0.12, 0.2] as const
/** share of its width with which a patch beside the parting starts */
const NARROW = 0.65
/** metres in which a spring of full width winds through its column once */
const WIND = 0.07
/** width of a spring along its length: it opens on the way down, and closes to a small curl at its end */
const spring = (along: number, tip: number) => {
  const ease = (a: number, b: number) => { const t = Math.max(0, Math.min(1, (along - a) / (b - a))); return t * t * (3 - 2 * t) }
  return (0.4 + 0.6 * ease(0, 0.55)) * (1 - (1 - tip) * ease(0.7, 1))
}
/** metres to either side over which the direction of a lock is taken */
const SOFT = 0.022
/** metres over which neighbouring locks shine as one, and how much of the direction they share */
const AROUND = 0.012, TOGETHER = 0.7

/** how early in the list the last of the locks along the hairline comes */
const LINED = 0.25

/** Every part of the list holds a fair share of the locks, those along the hairline all early, lower lashes and the single hairs of the head last, so that drawing only its start thins the hair evenly. Ropes come before all, then stubble. */
function fair(strands: Strand[], cost: (i: number) => number, mixed: boolean, covers: boolean, hides?: V3): number[] {
  const early = hides ? hiding(strands, cost, hides) : covers ? covering(strands) : undefined
  const turn = (i: number) => (early?.get(i) ?? (i * 0.6180339887) % 1) * (strands[i].lines ? LINED : 1)
  return strands.map((s, i) => ({ i, at: turn(i) + (s.edge ? s.edge[0] % 2 : (s.column === Column.hair || s.column === Column.fringe) && !mixed ? 1 : isRope(s.column) ? -2 : isFlat(s.column) ? -1 : 0) })).sort((a, b) => a.at - b.at).map((e) => e.i)
}

/** Which strands stay, and how much wider, so that they are `most` triangles together; none if all fit. Locks and single hairs lose the same share, ropes and stubble nothing. */
function under(most: number, strands: Strand[], kept: number[][]): [number, number][] | undefined {
  const cost = (i: number) => (kept[i].length - 1) * 2, group = (s: Strand) => (isRope(s.column) || isFlat(s.column) ? 0 : s.column === Column.hair ? 2 : 1), whole = [0, 0, 0], used = [0, 0, 0]
  strands.forEach((s, i) => (whole[group(s)] += cost(i)))
  const share = (most - whole[0]) / (whole[1] + whole[2])
  if (share >= 1) return
  return strands.flatMap((s, i): [number, number][] => { const g = group(s); return !g ? [[i, 1]] : (used[g] += cost(i)) <= share * whole[g] ? [[i, 1 / share]] : [] })
}

/** Each next lock is the one that lies furthest from all before it, by its root and its middle; 0..1 for each lock. Picked by chance, a few would leave slits. */
function covering(strands: Strand[]): Map<number, number> {
  const locks = strands.flatMap((s, i) => (s.column < Column.hair ? [i] : [])), count = locks.length, turns = new Map<number, number>()
  const spots = new Float32Array(count * 6), wide = locks.map((i) => strands[i].width), far = new Float32Array(count).fill(1)
  locks.forEach((i, k) => { const p = strands[i].points, middle = Math.floor(p.length / 6) * 3; for (let c = 0; c < 3; c++) (spots[k * 6 + c] = p[c]), (spots[k * 6 + 3 + c] = p[middle + c]) })
  for (let done = 0, next = 0; done < count; done++) {
    turns.set(locks[next], done / count)
    far[next] = -1
    const from = next * 6
    let most = -1
    for (let k = 0; k < count; k++) {
      if (far[k] < 0) continue
      let d = 0
      for (let c = 0; c < 6; c++) d += (spots[k * 6 + c] - spots[from + c]) ** 2
      if (d < far[k]) far[k] = d
      const worth = far[k] * wide[k] ** 0.1
      if (worth > most) (most = worth), (next = k)
    }
  }
  return turns
}

export function ribbons(grown: Strand[], { centre, depth, weights, close = 0.0005, mixed = false, sleek = false, combed = false, loose = false, dull, taut = 0, covers = false, hides, ears, most = Infinity }: RibbonOptions): Ribbons {
  let strands = grown, turns = strands.map(parted), kept = strands.map((s, i) => shaped(s.points, s.column === Column.hair ? (s.points.length < 24 ? 3 : 2) * close * (s.slack ?? 1) : s.phase !== undefined ? 0 : close * (s.slack ?? 1), turns[i])).map((keep, i) => (blunt(strands[i].column) ? [...new Set([...keep, ...(strands[i].column === Column.loc ? [1, 2, 3] : []), ...[4, 3, 2].map((k) => strands[i].points.length / 3 - k)])].sort((a, b) => a - b) : keep))
  const put = <T>(list: T[], order: number[]): T[] => order.map((i) => list[i]), first = fair(strands, (i) => 2 * (kept[i].length - 1), mixed, covers, hides)
  ;(strands = put(strands, first)), (turns = put(turns, first)), (kept = put(kept, first))
  const stays = under(most, strands, kept)
  if (stays) (strands = stays.map(([i, wide]) => ({ ...strands[i], width: strands[i].width * wide }))), (turns = stays.map(([i]) => turns[i])), (kept = stays.map(([i]) => kept[i]))
  // Only now, so that the same strands stay as without it and close up nothing changes. What comes before and after the locks keeps its place.
  if (ears) {
    const all = kept.reduce((sum, k) => sum + k.length - 1, 0)
    const drawn = (i: number) => {
      const { points: p, width, phase, tip } = strands[i], points = kept[i].flatMap((k) => [p[k * 3], p[k * 3 + 1], p[k * 3 + 2]]), gone = [0]
      for (let k = 3; k < points.length; k += 3) gone.push(gone[k / 3 - 1] + Math.hypot(points[k] - points[k - 3], points[k + 1] - points[k - 2], points[k + 2] - points[k - 1]))
      return { points, half: gone.map((g) => { const along = g / gone[gone.length - 1]; return width * (phase === undefined ? 1 - (1 - tip) * Math.max(0, (along - 0.5) / 0.5) ** 1.5 : spring(along, tip)) }) }
    }
    const order = sheltered(strands, (i) => (kept[i].length - 1) / all, drawn, ears)
    ;(strands = put(strands, order)), (turns = put(turns, order)), (kept = put(kept, order))
  }
  let points = 0
  for (const k of kept) points += k.length
  const verts = points * 2
  const out: Ribbons = {
    positions: new Float32Array(verts * 3), tangents: new Float32Array(verts * 3), mass: new Float32Array(verts * 4), hair: new Float32Array(verts * 4), depth: new Float32Array(verts * 3),
    indices: new Uint32Array((points - strands.length) * 6), ropes: 0, stubble: 0, singles: 0, skinIndex: new Uint16Array(verts * 4), skinWeight: new Float32Array(verts * 4),
  }
  if (strands[0]?.edge) out.edge = new Float32Array(verts * 2)
  const d = new Float32Array(4)
  let v = 0, t = 0
  const pulled = new Float32Array(taut ? verts : 0), strips = new Float32Array(taut ? verts : 0)
  for (const [which, s] of strands.entries()) {
    const p = s.points, keep = kept[which], n = keep.length
    if (taut) pulled.fill(s.hangs ? taut * 0.3 : taut, v, v + 2 * n), strips.fill(s.strip ?? s.random * 127, v, v + 2 * n)
    let whole = 0
    const gone = keep.map((k, i) => (whole += i ? Math.hypot(p[k * 3] - p[keep[i - 1] * 3], p[k * 3 + 1] - p[keep[i - 1] * 3 + 1], p[k * 3 + 2] - p[keep[i - 1] * 3 + 2]) : 0))
    // Stubs between braids do not shine like the long hair of the braids.
    const matt = isFlat(s.column) && out.ropes > 0
    const single = s.column === Column.hair, turn = gone[keep.indexOf(turns[which])] / whole
    // A lock gathers its hairs over its first millimetres; cut off square at the root it would show as a card.
    const roots = s.narrow ? NARROW : s.column <= Column.wisp && s.from === 0 ? (taut ? 0.12 : 0.25) : s.column === Column.loc ? 0.65 : isRope(s.column) ? 0.3 : 1
    // Columns that repeat start anywhere, or neighbours would wind in step.
    // The narrower a spring, the tighter it winds.
    const sizes = s.phase === undefined ? undefined : gone.map((g) => spring(g / whole, s.tip)), wound = [0]
    if (sizes) for (let i = 1; i < n; i++) wound.push(wound[i - 1] + (gone[i] - gone[i - 1]) / (WIND * Math.max(0.35, (sizes[i] + sizes[i - 1]) / 2)))
    const stretch = 1 - s.from, start = s.from - (repeats(s.column) ? s.random * 7.3 % 1 : 0)
    for (let i = 0; i < n; i++) {
      let from = Math.max(0, i - 1), to = Math.min(n - 1, i + 1)
      // The hairs of a lock do not all bend at the same place, so it turns more softly than its middle line.
      if (s.column <= Column.wisp) {
        while (from > 0 && gone[i] - gone[from] < SOFT) from--
        while (to < n - 1 && gone[to] - gone[i] < SOFT) to++
      }
      const a = keep[from] * 3, b = keep[to] * 3, c = keep[i] * 3
      const tx = p[b] - p[a], ty = p[b + 1] - p[a + 1], tz = p[b + 2] - p[a + 2]
      const tl = Math.hypot(tx, ty, tz) || 1
      // Out of the hair is away from the head, turned to where the hair is thinnest.
      let nx = p[c] - centre[0], ny = p[c + 1] - centre[1], nz = p[c + 2] - centre[2]
      if (ny < 0) ny *= Math.max(0, 1 + ny / 0.09)
      let nl = Math.hypot(nx, ny, nz) || 1
      depth(p[c], p[c + 1], p[c + 2], d)
      // Where many locks start or end the hair gets thinner along them. That says nothing of which side is out, and turned that way they would lie in a shade of their own.
      const slide = combed ? (d[1] * tx + d[2] * ty + d[3] * tz) / (tl * tl) : 0
      nx = (nx / nl) * 0.7 - d[1] + slide * tx; ny = (ny / nl) * 0.7 - d[2] + slide * ty; nz = (nz / nl) * 0.7 - d[3] + slide * tz
      nl = Math.hypot(nx, ny, nz) || 1
      nx /= nl; ny /= nl; nz /= nl
      // One lock rises over another, but light runs over the hair as over one surface: what lies on the head shines along that.
      const rise = (tx * nx + ty * ny + tz * nz) / tl, flat = s.column <= Column.wisp ? LIES * Math.max(0, Math.min(1, (0.85 - Math.abs(rise)) / 0.35)) * rise * tl : 0
      const fx = tx - nx * flat, fy = ty - ny * flat, fz = tz - nz * flat, fl = Math.hypot(fx, fy, fz) || 1
      // Stubs stand among others that no grid sees.
      if (s.normal) ([nx, ny, nz] = s.normal), (d[0] = 1.6)
      const along = whole ? gone[i] / whole : i / (n - 1)
      const past = turn ? Math.max(0, along - turn) / (1 - turn) : Math.max(0, (along - 0.5) / 0.5) ** 1.5
      const place = !turn ? along : along < turn ? (along / turn) * WHOLE[s.column] : WHOLE[s.column] + (1 - WHOLE[s.column]) * past
      const half = s.width * (sizes ? sizes[i] : single ? 1 - (1 - s.tip) * along * along : 1 - (1 - s.tip) * past) * (sizes ? 1 : roots + (1 - roots) * (taut && !isRope(s.column) ? smoothstep(0, Math.min(0.045, whole * 0.5), gone[i]) : Math.min(1, gone[i] / (isRope(s.column) ? 0.016 : s.narrow ? 0.005 : 0.009)))) * (blunt(s.column) ? Math.sqrt(1 - Math.max(0, 1 - (whole - gone[i]) / s.width) ** 2) : 1) * (s.column === Column.loc ? Math.sqrt(1 - Math.max(0, 1 - gone[i] / s.width) ** 2) : 1)
      let less = -(d[1] * nx + d[2] * ny + d[3] * nz)
      if (s.lining) less = Math.max(less, d[0] - LINING)
      // What a loc hides lies behind it, so the light on its outer side stays as it is.
      if (s.column === Column.loc && d[0] < SOLID) (less += SOLID - d[0]), (d[0] = SOLID)
      if (loose) {
        const out = (1 - smoothstep(...CROWN, ny)) * (1 - smoothstep(...TOP, p[c + 1] - centre[1])), told = less * (1 - SHELL * out)
        d[0] = Math.max(d[0] - SHELL * out * less, told + LEFT * out)
        less = told
      }
      for (let side = -1; side <= 1; side += 2) {
        const v3 = v * 3, v4 = v * 4
        out.positions[v3] = p[c]; out.positions[v3 + 1] = p[c + 1]; out.positions[v3 + 2] = p[c + 2]
        out.tangents[v3] = fx / fl; out.tangents[v3 + 1] = fy / fl; out.tangents[v3 + 2] = fz / fl
        out.mass[v4] = nx; out.mass[v4 + 1] = ny; out.mass[v4 + 2] = nz; out.mass[v4 + 3] = s.random
        out.hair[v4] = side * half; out.hair[v4 + 1] = s.column; out.hair[v4 + 2] = sizes ? s.phase! + wound[i] - wound[n - 1] : start + stretch * place; out.hair[v4 + 3] = matt ? 1 : along
        out.depth[v * 3] = d[0]; out.depth[v * 3 + 1] = less; out.depth[v * 3 + 2] = loose ? AGED * smoothstep(...AGES, gone[i]) : dull && !s.hangs ? dull([p[c], p[c + 1], p[c + 2]]) : 0
        if (s.edge) out.edge!.set(s.edge, v * 2)
        weights(p[c + 1], out.skinIndex, out.skinWeight, v4)
        v++
      }
      if (i > 0) {
        out.indices[t++] = v - 4; out.indices[t++] = v - 3; out.indices[t++] = v - 1
        out.indices[t++] = v - 4; out.indices[t++] = v - 1; out.indices[t++] = v - 2
      }
    }
    if (mixed || s.column !== Column.hair) out.singles = t
    if (isRope(s.column)) out.ropes = t
    if (isRope(s.column) || isFlat(s.column)) out.stubble = t
  }
  if (sleek) align(out)
  if (taut) ruffle(out, pulled, strips)
  return out
}

/** Moves the band of light on hair that is pulled tight a little further back or forward from strip to strip. Along a strip it stays the same, or the band would break into patches. */
function ruffle({ tangents, mass, hair }: Ribbons, taut: Float32Array, strips: Float32Array) {
  for (let v = 0; v < hair.length / 4; v++) {
    if (hair[v * 4 + 1] > Column.wisp) continue
    const own = mass[v * 4 + 3], strip = strips[v], tilt = taut[v] * (0.5 * Math.sin(strip) + 0.4 * Math.sin(2.3 * strip) + 0.25 * Math.sin(own * 311))
    const t = [0, 1, 2].map((k) => tangents[v * 3 + k] + tilt * mass[v * 4 + k]), l = Math.hypot(...t)
    for (let k = 0; k < 3; k++) tangents[v * 3 + k] = t[k] / l
  }
}

/** Turns the direction each lock shines in towards that of the hair around it, so that none lights up by itself. */
function align({ positions, tangents, hair }: Ribbons) {
  const most = hair.length / 8
  // The sum of each cell, by the number the cell got when it was first met; and for each point its eight cells and its share of them.
  const numbers = new Map<number, number>(), sums: number[] = [], cells = new Int32Array(most * 8), shares = new Float64Array(most * 8)
  const lies = (i: number) => hair[i * 8 + 1] <= Column.hair
  // Both edges of a ribbon are the same point.
  for (let i = 0; i < most; i++) if (lies(i)) {
    const v = i * 6, x = positions[v] / AROUND + 512, y = positions[v + 1] / AROUND + 512, z = positions[v + 2] / AROUND + 512
    const a = Math.floor(x), b = Math.floor(y), c = Math.floor(z), width = Math.abs(hair[i * 8])
    for (let k = 0; k < 8; k++) {
      const p = k & 1, q = (k >> 1) & 1, r = k >> 2, key = ((a + p) * 1024 + b + q) * 1024 + c + r
      const share = (p ? x - a : 1 - (x - a)) * (q ? y - b : 1 - (y - b)) * (r ? z - c : 1 - (z - c)), w = share * width
      let at = numbers.get(key)
      if (at === undefined) numbers.set(key, (at = sums.length)), sums.push(0, 0, 0)
      cells[i * 8 + k] = at
      shares[i * 8 + k] = share
      sums[at] += w * tangents[v]; sums[at + 1] += w * tangents[v + 1]; sums[at + 2] += w * tangents[v + 2]
    }
  }
  for (let i = 0; i < most; i++) if (lies(i)) {
    const v = i * 6
    let x = 0, y = 0, z = 0
    for (let k = i * 8; k < i * 8 + 8; k++) (x += shares[k] * sums[cells[k]]), (y += shares[k] * sums[cells[k] + 1]), (z += shares[k] * sums[cells[k] + 2])
    const l = Math.hypot(x, y, z) || 1
    x = (x / l) * TOGETHER + tangents[v] * (1 - TOGETHER); y = (y / l) * TOGETHER + tangents[v + 1] * (1 - TOGETHER); z = (z / l) * TOGETHER + tangents[v + 2] * (1 - TOGETHER)
    const m = Math.hypot(x, y, z) || 1
    tangents[v] = tangents[v + 3] = x / m; tangents[v + 1] = tangents[v + 4] = y / m; tangents[v + 2] = tangents[v + 5] = z / m
  }
}
