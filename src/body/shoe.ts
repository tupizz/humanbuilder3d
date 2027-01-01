/** A closed shoe of its own, in rings from the sole to the collar, sized by the bare foot that it hides. */
type Flat = [x: number, z: number]
type Point = [x: number, y: number, z: number]

/** places from heel to ball and from ball to toe, on each side of the shoe */
const BACK = 14, FRONT = 10, SIDE = BACK + FRONT, RING = SIDE * 2
/** how far along the upper each of its rings lies */
const UPPER = [0, 0.07, 0.17, 0.3, 0.44, 0.58, 0.72, 0.86, 1]
/** what is sole and what is upper; between two strips the vertices are doubled, so the edge stays sharp */
const STRIPS: { rings: number[]; sole: boolean }[] = [
  { rings: [1, 2], sole: true },
  { rings: [3, 4], sole: false },
  { rings: UPPER.map((_, i) => 5 + i), sole: false },
  { rings: [5 + UPPER.length, 6 + UPPER.length], sole: false },
  { rings: [7 + UPPER.length, 8 + UPPER.length], sole: false },
]
const RINGS = 9 + UPPER.length, LAST = RINGS - 1
export const SHOE_VERTICES = RING * RINGS

/** The triangles of one shoe, facing out; `sole` tells for each whether it is sole. */
export const SHOE = (() => {
  const indices: number[] = [], sole: number[] = []
  const quad = (a: number, b: number, c: number, d: number, s: boolean) => (indices.push(a, c, b, a, d, c), sole.push(+s, +s))
  for (const { rings, sole: s } of STRIPS) for (let r = 0; r + 1 < rings.length; r++) for (let k = 0; k < RING; k++) {
    const l = (k + 1) % RING, low = rings[r] * RING, high = rings[r + 1] * RING
    quad(low + k, low + l, high + l, high + k, s)
  }
  // both floors go straight across, so they bend with the ball
  for (let k = 0; k < SIDE; k++) {
    const a = k, b = k + 1, c = (RING - k - 1) % RING, d = (RING - k) % RING, up = LAST * RING
    quad(a, d, c, b, true)
    quad(up + a, up + b, up + c, up + d, false)
  }
  return { indices, sole }
})()

const smooth = (from: number, to: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)))
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** The outline of points seen from above, without its hollows and with round corners. */
function outline(points: Flat[]): Flat[] {
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (list: Flat[]) => {
    const out: Flat[] = []
    for (const p of list) {
      while (out.length > 1) {
        const [o, a] = [out[out.length - 2], out[out.length - 1]]
        if ((a[0] - o[0]) * (p[1] - o[1]) - (a[1] - o[1]) * (p[0] - o[0]) > 0) break
        out.pop()
      }
      out.push(p)
    }
    out.pop()
    return out
  }
  let line = [...half(points), ...half(points.slice().reverse())]
  for (let i = 0; i < 4; i++) line = line.flatMap((a, k): Flat[] => {
    const b = line[(k + 1) % line.length]
    return [[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]]
  })
  return line
}

/** The radius of a ring of points around its middle, as smooth as leather and never inside the ring. */
function round(ring: Flat[], middle: Flat): (angle: number) => number {
  const polar = ring.map(([x, z]) => [Math.atan2(x - middle[0], z - middle[1]), Math.hypot(x - middle[0], z - middle[1])]).sort((a, b) => a[0] - b[0])
  const STEPS = 144, NEAR = [-2, -1, 0, 1, 2]
  const even = Array.from({ length: STEPS }, (_, i) => {
    const angle = -Math.PI + (i / STEPS) * 2 * Math.PI, next = polar.findIndex((p) => p[0] > angle), b = polar[next < 0 ? 0 : next], a = polar[next < 1 ? polar.length - 1 : next - 1]
    const gap = (b[0] - a[0] + 2 * Math.PI) % (2 * Math.PI) || 1
    return mix(a[1], b[1], ((angle - a[0] + 2 * Math.PI) % (2 * Math.PI)) / gap)
  })
  const around = (row: number[], i: number) => NEAR.map((k) => row[(i + k + STEPS) % STEPS])
  // the widest place nearby, evened out over the same way, is nowhere less than the ring
  const wide = even.map((_, i) => Math.max(...around(even, i))), soft = wide.map((_, i) => around(wide, i).reduce((sum, r) => sum + r, 0) / NEAR.length)
  return (angle) => {
    const at = ((angle + 3 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * STEPS, i = Math.floor(at)
    return mix(soft[i % STEPS], soft[(i + 1) % STEPS], at - i)
  }
}

/** The straight cut nearest to a hem: its height at every depth. */
export function level(hem: Point[]): (z: number) => number {
  const high = hem.reduce((n, p) => n + p[1], 0) / hem.length, deep = hem.reduce((n, p) => n + p[2], 0) / hem.length
  const slope = hem.reduce((n, p) => n + (p[1] - high) * (p[2] - deep), 0) / hem.reduce((n, p) => n + (p[2] - deep) ** 2, 0)
  return (z) => high + slope * (z - deep)
}

/**
 * One shoe: `foot` is the bare skin it hides, `hem` the ring where the skin of the leg goes into it, `ball` the depth of
 * the joint that bends it. Metres, `s` is the size of the person. `toe` says how much of each vertex goes with the toes.
 */
export function shoe(foot: Point[], hem: Point[], ball: number, s: number): { positions: Float32Array; toe: Float32Array } {
  const line = outline(foot.filter((p) => p[1] < 0.045 * s).map((p) => [p[0], p[2]])), around = 0.005 * s
  const heel = Math.min(...line.map((p) => p[1])), tip = Math.max(...line.map((p) => p[1]))
  const across = (z: number): Flat => {
    let low = Infinity, high = -Infinity
    for (let i = 0; i < line.length; i++) {
      const a = line[i], b = line[i + 1 < line.length ? i + 1 : 0]
      if (a[1] > z === b[1] > z) continue
      const x = mix(a[0], b[0], (z - a[1]) / (b[1] - a[1]))
      low = Math.min(low, x)
      high = Math.max(high, x)
    }
    return [low, high]
  }
  const back = line.find((p) => p[1] === heel)![0], station = (i: number) => {
    const t = i < BACK ? i / BACK : (i - BACK) / FRONT, eased = (1 - Math.cos(Math.PI * t)) / 2
    return i < BACK ? mix(heel, ball, eased) : mix(ball, tip, eased)
  }
  // each place along the shoe: its depth and how the foot lies across it
  const places = Array.from({ length: SIDE + 1 }, (_, i) => {
    const z = station(i)
    return { z, across: across(Math.min(Math.max(z, heel + 0.03 * s), tip - 0.05 * s)) }
  })
  // no toe shows in the line from the ball to the front, and the heel has no corner
  const even = (ring: Flat[]) => {
    const long = ring[0][1]
    for (let lap = 0; lap < 12; lap++) ring = ring.map((p, k): Flat => {
      if (Math.abs(k - SIDE) > FRONT + 3 && Math.abs(k - SIDE) < SIDE - 6) return p
      const a = ring[(k + RING - 1) % RING], b = ring[(k + 1) % RING]
      return [p[0] / 2 + (a[0] + b[0]) / 4, p[1] / 2 + (a[1] + b[1]) / 4]
    })
    // evening out draws the heel in; it goes back to where it was
    const short = ring[0][1] - long
    return ring.map(([x, z]): Flat => [x, z - short * (1 - smooth(long, ball, z))])
  }
  // where every place of the ring stands on the outline, `out` metres outside the foot
  const edge = (out: number): Flat[] => even(Array.from({ length: RING }, (_, k) => {
    const { z, across: [a, b] } = places[k <= SIDE ? k : RING - k], wide = mix(heel - out, tip + 0.005 * s + out, (z - heel) / (tip - heel))
    if (k === 0) return [back, wide]
    // both ends close in an arc, whatever the toes do
    const end = Math.max(0, 1 - (tip - z) / (0.075 * s), 1 - (z - heel) / (0.03 * s))
    return [(a + b) / 2 + (k < SIDE ? 1 : -1) * ((b - a) / 2 + out) * Math.sqrt(1 - end ** 2.4), wide]
  }))

  const middle: Flat = [hem.reduce((n, p) => n + p[0], 0) / hem.length, (Math.min(...hem.map((p) => p[2])) + Math.max(...hem.map((p) => p[2]))) / 2]
  const radius = round(hem.map((p) => [p[0], p[2]]), middle)
  const cut = level(hem)
  const collar = (k: number, out: number, up: number): Point => {
    const i = k <= SIDE ? k : RING - k, angle = Math.PI * (1 - ((station(i) - heel) / (tip - heel)) ** 0.6) * (k <= SIDE ? 1 : -1), r = radius(angle) + out
    const x = middle[0] + Math.sin(angle) * r, z = middle[1] + Math.cos(angle) * r
    return [x, cut(z) + up, z]
  }

  const positions = new Float32Array(SHOE_VERTICES * 3), sole = edge(around), under = edge(around - 0.003 * s), upper = edge(around - 0.002 * s)
  const put = (ring: number, k: number, p: Point) => positions.set(p, (ring * RING + k) * 3)
  for (let k = 0; k < RING; k++) {
    const [x, z] = sole[k], [u, w] = upper[k], thick = mix(0.028, 0.022, smooth(heel, ball, z)) * s
    put(0, k, [under[k][0], 0, under[k][1]])
    put(1, k, [under[k][0], 0, under[k][1]])
    put(2, k, [x, thick, z])
    put(3, k, [x, thick, z])
    put(4, k, [u, thick, w])
    const top = collar(k, 0.003 * s, 0.003 * s), far = smooth(0.02 * s, 0.1 * s, Math.hypot(top[0] - u, top[2] - w))
    // over the toes it first goes up and then back, at the heel straight up
    const first = [mix(-0.1, 0, far), mix(mix(thick, top[1], 0.33), 0.048 * s, far)], second = [mix(0.3, 0.5, far), mix(mix(thick, top[1], 0.67), 0.055 * s, far)]
    UPPER.forEach((t, i) => {
      const a = (1 - t) ** 3, b = 3 * t * (1 - t) ** 2, c = 3 * t * t * (1 - t), d = t ** 3, on = b * first[0] + c * second[0] + d
      put(5 + i, k, [mix(u, top[0], on), a * thick + b * first[1] + c * second[1] + d * top[1], mix(w, top[2], on)])
    })
    const at = 5 + UPPER.length, inner = collar(k, -0.001 * s, 0.003 * s)
    put(at, k, top)
    put(at + 1, k, inner)
    put(at + 2, k, inner)
    // the lining ends inside the ankle, so nobody looks into the shoe
    put(at + 3, k, [mix(middle[0], inner[0], 0.7), inner[1] - 0.02 * s, mix(middle[1], inner[2], 0.7)])
  }
  const toe = Float32Array.from({ length: SHOE_VERTICES }, (_, v) => {
    // leather gives over a longer way than the sole
    const way = (v < 5 * RING ? 0.018 : 0.03) * s
    return smooth(ball - way, ball + way, positions[v * 3 + 2])
  })
  return { positions, toe }
}

/** The last of a closed shoe. Other uppers use these same stations, the heel at zero and the toe halfway round. */
export const LAST_SHAPE = { ring: RING, collar: 4 + UPPER.length, sole: 2, toe: SIDE }
