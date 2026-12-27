/** Trousers, or shorts when they end above the knee: a curtain round the hips, and one round each leg. */
import { cut, largest, rings, whole, type Anchor, type Pattern } from './cut.ts'
import { ARM, at, curtain, dots, GAP, HEM, LEG, NY, read, sew, shareOf, smooth, turnOf, under, type Body, type Garment } from './drape.ts'

export interface Trousers { pattern: Pattern; waist: number[]; legs: number[][] }

const crotch = ({ joined: { positions: p }, rest }: Body) => {
  const hip = rest[at('thigh_l')][1]
  let low = hip
  for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i]) < 0.006 && p[i + 1] > hip - 0.25) low = Math.min(low, p[i + 1])
  return low
}

/** `length` 1 rests on the shoe once it hangs, 0 at the knee. */
export function trouserPattern(body: Body, length = 1): Trousers {
  const { joined, rest } = body, p = joined.positions, arm = shareOf(joined, ARM), hip = rest[at('thigh_l')][1], knee = rest[at('calf_l')][1], ankle = rest[at('foot_l')][1]
  const place = (a: Anchor, k: number) => a.reduce((s, [v, w]) => s + w * p[v * 3 + k], 0)
  const end = length ? knee + (ankle + 0.03 - knee) * length : knee + 0.06, top = hip + 0.09
  let m = whole(joined.indices, (a, b, c) => [a, b, c].every((v) => arm[v] < 0.1 && p[v * 3 + 1] > end - 0.08 && p[v * 3 + 1] < top + 0.08))
  m = largest(cut(cut(m, (a) => top - place(a, 1)), (a) => place(a, 1) - end))
  const height = (ring: number[]) => ring.reduce((s, v) => s + place(m.anchors[v], 1), 0) / ring.length
  const open = rings(m.corners).sort((a, b) => height(b) - height(a))
  return { pattern: m, waist: open[0], legs: open.slice(1, 3) }
}

/** how far the hem falls below the ankle it was cut at: onto the instep in front, further at the heel */
const FALL = { front: 0.03, heel: 0.045 }

/** Seen from the side the cloth falls from belly and seat in one line: it comes in by a fifth of the way down at most, snug cloth by more. */
const SLOPE = { easy: 0.19, snug: 0.42 }, CELL = 0.02
function hang(goal: Float32Array, lowest: number, slope: number): void {
  let top = 0
  for (let i = 1; i < goal.length; i += 3) top = Math.max(top, goal[i])
  const rows = Math.ceil((top - lowest) / CELL) + 2, level = (y: number) => Math.max(0, (top - y) / CELL)
  const [front, back] = [1, -1].map((way) => {
    const now = new Float32Array(rows).fill(0.01)
    for (let i = 0; i < goal.length; i += 3) { const j = Math.min(rows - 1, Math.round(level(goal[i + 1]))); now[j] = Math.max(now[j], way * goal[i + 2]) }
    // a row without the frontmost vertex is no hollow
    const full = now.map((d, j) => Math.max(d, Math.min(now[Math.max(0, j - 1)], now[Math.min(rows - 1, j + 1)]))), line = full.slice()
    for (let j = 1; j < rows; j++) line[j] = Math.max(line[j], line[j - 1] - slope * CELL)
    // where there is no cloth the row above speaks
    const by = full.map((d, j) => line[j] / d)
    for (let j = 1; j < rows; j++) if (full[j] <= 0.01) by[j] = by[j - 1]
    return by
  })
  for (let i = 0; i < goal.length; i += 3) {
    const by = goal[i + 2] > 0 ? front : back, l = Math.min(rows - 1.001, level(goal[i + 1])), j = Math.floor(l)
    goal[i + 2] *= by[j] + (by[j + 1] - by[j]) * (l - j)
  }
}

/** Over the seat the cloth goes straight from one side to the other, down to `fork`: what lies deeper than the row it is in comes out to it. */
function bridge(goal: Float32Array, middle: number, fork: number): void {
  const row = (y: number) => {
    let deep = 0, all = 0
    for (let i = 0; i < goal.length; i += 3) {
      const near = goal[i + 2] < middle && Math.abs(goal[i]) > 0.03 && Math.abs(goal[i]) < 0.09 ? Math.exp(-(((goal[i + 1] - y) / 0.015) ** 2)) * Math.exp((middle - goal[i + 2]) * 150) : 0
      deep += near * goal[i + 2]; all += near
    }
    return all ? deep / all : 0
  }
  const rows = Array.from({ length: 24 }, (_, j) => row(fork - 0.04 + j * 0.01))
  for (let i = 0; i < goal.length; i += 3) {
    const share = smooth(0.06, 0.03, Math.abs(goal[i])) * smooth(fork - 0.02, fork + 0.02, goal[i + 1]) * smooth(middle, middle - 0.03, goal[i + 2]), l = (goal[i + 1] - fork + 0.04) / 0.01, j = Math.floor(l)
    if (share > 0 && j < rows.length - 1) goal[i + 2] += share * Math.min(0, rows[j] + (rows[j + 1] - rows[j]) * (l - j) + 0.002 - goal[i + 2])
  }
}

export function drapeTrousers(plan: Trousers, body: Body, snug = false): Garment {
  const { joined, rest } = body, { anchors } = plan.pattern, n = anchors.length, p = joined.positions, armOf = shareOf(joined, ARM), legOf = shareOf(joined, LEG)
  const { skin, normal } = under(plan.pattern, joined), hip = rest[at('thigh_l')], fork = crotch(body), axis = hip[0]
  const slope = snug ? SLOPE.snug : SLOPE.easy, lowest = plan.legs.reduce((s, ring) => s + ring.reduce((t, v) => t + skin[v * 3 + 1], 0) / ring.length, 0) / plan.legs.length
  const goal = new Float32Array(n * 3), hold = new Float32Array(n), side = new Float32Array(n)

  let zc = 0, many = 0
  for (let v = 0; v < armOf.length; v++) if (armOf[v] < 0.1 && Math.abs(p[v * 3 + 1] - hip[1]) < 0.08) (zc += p[v * 3 + 2]), many++
  zc /= many
  const y0 = fork - 0.16, y1 = hip[1] + 0.16, dy = (y1 - y0) / (NY - 1)
  const hips = curtain(dots(joined, (v) => armOf[v] < 0.1 && p[v * 3 + 1] > y0 - 0.05 && p[v * 3 + 1] < y1 + 0.05, (x, y, z) => [turnOf(x, z - zc), (y - y0) / dy, Math.hypot(x, z - zc)]), () => 0.007, 0.08, dy)
  // one leg, from the fork down; the other is its mirror. The outer side is close, where the hands pass
  const t0 = lowest - 0.01, t1 = fork + 0.01, dt = (t1 - t0) / (NY - 1)
  const leg = curtain(dots(joined, (v) => legOf[v] > 0.3 && p[v * 3] > 0 && p[v * 3 + 1] > t0 - 0.05 && p[v * 3 + 1] < t1 + 0.05, (x, y, z) => [turnOf(x - axis, z), (y - t0) / dt, Math.hypot(x - axis, z)]), (turn) => 0.01 - 0.004 * Math.max(0, Math.sin(turn * 2 * Math.PI)), 0.05, dt)
  for (let i = 0; i < n; i++) {
    const [x, y, z] = skin.subarray(i * 3, i * 3 + 3), s = Math.sign(x) || 1
    // where thighs touch, the skin folds in between them and the cloth spans the groove
    const middle = smooth(0.05, 0.02, Math.abs(x)), groove = smooth(-0.01, 0.01, z - zc) * middle, cleft = smooth(0, -0.015, z - zc) * middle, ahead = z - zc + groove * Math.max(0, 0.07 - (z - zc)) - cleft * Math.max(0, 0.07 + (z - zc))
    const down = 1 - smooth(fork - 0.06 - 0.1 * smooth(0.04, 0.1, Math.abs(x)), fork + 0.01, y), r = Math.hypot(x, ahead) || 1e-3, R = Math.max(r + GAP, read(hips, turnOf(x, ahead), (y - y0) / dy)), a = s * x - axis, ra = Math.hypot(a, z) || 1e-3, Ra = Math.max(ra + GAP, read(leg, turnOf(a, z), (y - t0) / dt))
    // near the fork the cloth lies on the skin; in front it hangs almost down to it
    const front = Math.max(groove, 0.8 * cleft, smooth(0, 0.05, z - zc)), seat = (1 - down) * Math.max(smooth(0.04, 0.1, Math.abs(x)), smooth(fork - 0.03 * front, fork + 0.09 - 0.02 * front, y))
    const hung = [(x * R) / r, y, zc + (ahead * R) / r], fallen = [s * Math.max(0.0015, axis + (a * Ra) / ra), y, (z * Ra) / ra]
    for (let k = 0; k < 3; k++) goal[i * 3 + k] = skin[i * 3 + k] + normal[i * 3 + k] * 0.007
    for (let k = 0; k < 3; k++) goal[i * 3 + k] += seat * (hung[k] - goal[i * 3 + k]) + down * (fallen[k] - goal[i * 3 + k])
    hold[i] = 0.1 + 0.5 * Math.max(seat, down * smooth(fork - 0.35, fork - 0.1, y)) + 0.08 * down + 0.35 * Math.max(groove, cleft) * seat
    side[i] = y < fork - 0.01 ? s : 0
  }
  hang(goal, lowest, slope)
  for (const v of plan.legs.flat()) goal[v * 3 + 1] = lowest
  // the shin gives the length, so that no single row is stretched
  if (lowest < rest[at('calf_l')][1] - 0.2) for (let i = 0; i < n; i++) {
    const share = Math.max(0, Math.min(1, 1 - (goal[i * 3 + 1] - lowest) / 0.2)), back = smooth(0.03, -0.05, goal[i * 3 + 2] - rest[at('foot_l')][2])
    goal[i * 3 + 1] -= share * share * (FALL.front + (FALL.heel - FALL.front) * back)
  }
  return sew(plan.pattern, body, goal, hold, skin, normal, [{ ring: plan.waist, rows: HEM }, ...plan.legs.map((ring) => ({ ring, rows: HEM, seamed: true }))], new Uint8Array(n), (b) => b, side, [], undefined, (hung) => { hang(hung, lowest, slope); bridge(hung, zc, fork) })
}
