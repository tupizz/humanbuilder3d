/** Trousers, or shorts when they end above the knee: a curtain round the hips, and one round each leg. */
import { BONES } from '../body/skeleton.ts'
import { cut, largest, refine, rings, whole, type Anchor, type Pattern } from './cut.ts'
import { ARM, at, curtain, dots, HEM, LEG, mean, NY, read, sew, shareOf, smooth, turnOf, under, type Body, type Garment } from './drape.ts'

export interface Trousers { pattern: Pattern; waist: number[]; legs: number[][] }

/** Height and depth of the lowest skin between the legs. */
const crotch = ({ joined: { positions: p }, rest }: Body) => {
  const hip = rest[at('thigh_l')][1]
  let low = hip, z = 0
  for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i]) < 0.006 && p[i + 1] > hip - 0.25 && p[i + 1] < low) (low = p[i + 1]), (z = p[i + 2])
  return { low, z }
}

/** `length` 1 rests on the shoe once it hangs, 0 at the knee. */
export function trouserPattern(body: Body, length = 1): Trousers {
  const { joined, rest } = body, p = joined.positions, arm = shareOf(joined, ARM), hip = rest[at('thigh_l')][1], knee = rest[at('calf_l')][1], ankle = rest[at('foot_l')][1]
  const place = (a: Anchor, k: number) => a.reduce((s, [v, w]) => s + w * p[v * 3 + k], 0)
  const end = length ? knee + (ankle + 0.03 - knee) * length : knee + 0.06, top = hip + 0.09
  let m = whole(joined.indices, (a, b, c) => [a, b, c].every((v) => arm[v] < 0.1 && p[v * 3 + 1] > end - 0.08 && p[v * 3 + 1] < top + 0.08))
  // the cloth turns sharply between the legs
  const { low } = crotch(body), inside = (a: Anchor) => Math.abs(place(a, 0)) < 0.1 && Math.abs(place(a, 1) - low + 0.02) < 0.11
  m = refine(m, (a, b) => inside(a) && inside(b) && Math.hypot(...[0, 1, 2].map((k) => place(a, k) - place(b, k))) > 0.012)
  m = largest(cut(cut(m, (a) => top - place(a, 1)), (a) => place(a, 1) - end))
  const height = (ring: number[]) => ring.reduce((s, v) => s + place(m.anchors[v], 1), 0) / ring.length
  const open = rings(m.corners).sort((a, b) => height(b) - height(a))
  return { pattern: m, waist: open[0], legs: open.slice(1, 3) }
}

/** a narrow one, that bends over the shoe with the cloth */
const CUFF: typeof HEM = [...HEM.slice(0, -1), [-0.012, 0.0075]]
/** how far the hem falls below the ankle it was cut at: onto the instep in front, further at the heel */
const FALL = { front: 0.037, heel: 0.045 }

/** The hips let go of the cloth towards the knee: it comes in by a fifth of the way down at most, snug cloth by more. */
const SLOPE = { easy: 0.15, snug: 0.38 }

/** The lower of two distances, rounded over `k` where they meet. */
const union = (a: number, b: number, k: number) => { const h = Math.max(0, k - Math.abs(a - b)) / (k || 1); return Math.min(a, b) - (h * h * k) / 4 }

/** `drop` is how far below the skin the legs part, `front` and `seat` how much higher the seam between them starts there. */
const FORK = { drop: 0.022, front: 0.035, seat: 0.045 }

export function drapeTrousers(plan: Trousers, body: Body, snug = false): Garment {
  const { joined, rest } = body, { anchors } = plan.pattern, n = anchors.length, p = joined.positions, armOf = shareOf(joined, ARM), legOf = shareOf(joined, LEG)
  const { skin, normal } = under(plan.pattern, joined), hip = rest[at('thigh_l')], { low: fork, z: deep } = crotch(body), axis = hip[0]
  const slope = snug ? SLOPE.snug : SLOPE.easy, lowest = plan.legs.reduce((s, ring) => s + ring.reduce((t, v) => t + skin[v * 3 + 1], 0) / ring.length, 0) / plan.legs.length
  const goal = new Float32Array(n * 3), hold = new Float32Array(n), keep = new Float32Array(n), side = new Float32Array(n)

  let zc = 0, many = 0
  for (let v = 0; v < armOf.length; v++) if (armOf[v] < 0.1 && Math.abs(p[v * 3 + 1] - hip[1]) < 0.08) (zc += p[v * 3 + 2]), many++
  zc /= many
  const middle = Math.max(zc - 0.02, Math.min(zc + 0.02, deep))
  const y0 = fork - 0.16, y1 = hip[1] + 0.16, dy = (y1 - y0) / (NY - 1)
  const hips = curtain(dots(joined, (v) => armOf[v] < 0.1 && p[v * 3 + 1] > y0 - 0.05 && p[v * 3 + 1] < y1 + 0.05, (x, y, z) => [turnOf(x, z - zc), (y - y0) / dy, Math.hypot(x, z - zc)]), () => 0.007, 0.08, dy)
  // one leg, from the fork down; the other is its mirror. The outer side is close, where the hands pass
  const t0 = lowest - 0.01, t1 = fork + 0.01, dt = (t1 - t0) / (NY - 1)
  const leg = curtain(dots(joined, (v) => legOf[v] > 0.3 && p[v * 3] > 0 && p[v * 3 + 1] > t0 - 0.05 && p[v * 3 + 1] < t1 + 0.05, (x, y, z) => [turnOf(x - axis, z), (y - t0) / dt, Math.hypot(x - axis, z)]), (turn) => 0.01 - 0.004 * Math.max(0, Math.sin(turn * 2 * Math.PI)), 0.05, dt)
  // one surface: what hangs from the hips, with a floor that curves up in front and behind, melts into the two legs
  const low = fork - FORK.drop
  const ahead = read(hips, 0, (fork - y0) / dy) + zc - middle, behind = read(hips, 0.5, (fork - y0) / dy) - zc + middle
  const floor = (x: number, z: number) => { const half = z > middle ? ahead : behind; return low + (z > middle ? FORK.front : FORK.seat) * Math.min(1.5, Math.abs(z - middle) / half) ** 2.2 - 1.6 * Math.max(0, Math.abs(x) - 0.004) }
  const calm = (turn: number, level: number) => (read(leg, turn, level - 3) + read(leg, turn, level) + read(leg, turn, level + 3)) / 3
  // starts without a kink
  const late = (d: number) => (d > 0 ? (slope * d * d) / (d + 0.1) : 0)
  const away = (x: number, y: number, z: number, s: number) => {
    const hung = -union(-(Math.hypot(x, z - zc) - read(hips, turnOf(x, z - zc), (y - y0) / dy) + late(fork + 0.1 - y)), y - floor(x, z), 0.05), a = (s || 1) * x - axis
    const fallen = -union(-(Math.hypot(a, z) - calm(turnOf(a, z), (y - t0) / dt) + Math.max(0, y - fork) * 0.3 * smooth(0.02, axis, Math.abs(x))), s * x - 0.0015, 0.04)
    return union(hung, fallen, 0.08)
  }
  // thighs that press on each other cross the middle, so the bones tell left from right
  const [ofLeft, ofRight] = ['l', 'r'].map((s) => mean(plan.pattern, shareOf(joined, new Set([...LEG].filter((b) => BONES[b].endsWith(`_${s}`))))))
  const near: Set<number>[] = Array.from({ length: n }, () => new Set()), corners = plan.pattern.corners, rim = new Set([plan.waist, ...plan.legs].flat())
  corners.forEach((a, i) => { const b = corners[i % 3 === 2 ? i - 2 : i + 1]; near[a].add(b); near[b].add(a) })
  for (let i = 0; i < n; i++) {
    const [x, y, z] = skin.subarray(i * 3, i * 3 + 3), own = 0.02 + 0.1 * smooth(middle - 0.03, middle + 0.03, z), apart = Math.max(smooth(0.06, 0.12, Math.abs(x)), smooth(0.14, 0.22, Math.abs(y - low)))
    for (let k = 0; k < 3; k++) goal[i * 3 + k] = skin[i * 3 + k] + normal[i * 3 + k] * 0.007
    side[i] = Math.abs(ofLeft[i] - ofRight[i]) > 0.1 ? Math.sign(ofLeft[i] - ofRight[i]) : Math.abs(x) < 1e-3 ? 0 : Math.sign(x)
    hold[i] = own + (0.3 - own) * apart; keep[i] = own * (1 - apart)
  }
  const first = goal.slice(), e = 0.002, FREE = 30
  // taut between what holds it, which smooths out the folds of the skin; then onto the surface
  for (let round = 0; round < 2 * FREE; round++) for (let i = 0; i < n; i++) {
    const v = i * 3, own = (round < FREE ? hold : keep)[i], s = side[i]
    if (!rim.has(i)) for (let k = 0; k < 3; k++) { let m = 0; for (const j of near[i]) m += goal[j * 3 + k]; goal[v + k] = own * first[v + k] + (1 - own) * (goal[v + k] + m / near[i].size) / 2 }
    if (!s) goal[v] = 0
    if (round >= FREE) {
      const [x, y, z] = goal.subarray(v, v + 3), f = away(x, y, z, s), gx = (away(x + e, y, z, s) - f) / e, gy = rim.has(i) ? 0 : (away(x, y + e, z, s) - f) / e, gz = (away(x, y, z + e, s) - f) / e, l = Math.max(0.3, gx * gx + gy * gy + gz * gz)
      const go = Math.max(-0.02, Math.min(0.02, f)) / l
      goal[v] -= go * gx; goal[v + 1] -= go * gy; goal[v + 2] -= go * gz
    }
  }
  for (let i = 0; i < n; i++) (hold[i] = 1), (side[i] = goal[i * 3 + 1] < low - 0.015 ? side[i] : 0)
  for (const v of plan.legs.flat()) goal[v * 3 + 1] = lowest
  // the shin gives the length, so that no single row is stretched
  if (lowest < rest[at('calf_l')][1] - 0.2) for (let i = 0; i < n; i++) {
    const share = Math.max(0, Math.min(1, 1 - (goal[i * 3 + 1] - lowest) / 0.2)), back = smooth(0.03, -0.05, goal[i * 3 + 2] - rest[at('foot_l')][2])
    goal[i * 3 + 1] -= share * share * (FALL.front + (FALL.heel - FALL.front) * back)
  }
  return sew(plan.pattern, body, goal, hold, skin, normal, [{ ring: plan.waist, rows: HEM }, ...plan.legs.map((ring) => ({ ring, rows: CUFF, seamed: true }))], new Uint8Array(n), (b) => b, side)
}
