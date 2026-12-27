/** The line between shirt and shorts rides on vertices. This slides them along the skin of the finished person, whose shape stays. */

interface Mover {
  vertex: number
  /** how much of the way it goes along with the band */
  share: number
  /** the two vertices of the band on either side of it, and how far it is from the first to the second */
  between: [number, number, number]
  /** first corners of the triangles it may land on */
  near: number[]
}

export interface Waistband {
  hem: number[]
  movers: Mover[]
}

/** over this height above and under the band the skin goes along less and less, metres */
const REACH = 0.05
const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI))

export function waistband(indices: ArrayLike<number>, average: ArrayLike<number>, trunk: (vertex: number) => boolean, shirt: (triangle: number) => boolean, shorts: (triangle: number) => boolean): Waistband {
  const over = new Set<number>(), under = new Set<number>(), body: number[] = []
  for (let t = 0; t < indices.length; t += 3) {
    const corners = [indices[t], indices[t + 1], indices[t + 2]]
    if (shirt(t / 3)) corners.forEach((v) => over.add(v))
    if (shorts(t / 3)) corners.forEach((v) => under.add(v))
    if (corners.every(trunk)) body.push(t)
  }
  const y = (v: number) => average[v * 3 + 1], angle = (v: number) => Math.atan2(average[v * 3], average[v * 3 + 2])
  const hem = [...over].filter((v) => under.has(v)).sort((a, b) => angle(a) - angle(b)), movers: Mover[] = []
  for (const vertex of new Set(body.flatMap((t) => [indices[t], indices[t + 1], indices[t + 2]]))) {
    const own = angle(vertex), at = hem.indexOf(vertex)
    const after = hem.findIndex((v) => angle(v) > own), b = after < 0 ? 0 : after, a = (b + hem.length - 1) % hem.length, gap = wrap(angle(hem[b]) - angle(hem[a]))
    const between: Mover['between'] = at < 0 ? [hem[a], hem[b], gap ? wrap(own - angle(hem[a])) / gap : 0] : [vertex, vertex, 0]
    const far = Math.min(1, Math.abs(y(vertex) - y(between[0]) * (1 - between[2]) - y(between[1]) * between[2]) / REACH), share = (1 - far) ** 2 * (1 + 2 * far)
    if (share < 1e-3) continue
    const near = body.filter((t) => [0, 1, 2].some((k) => Math.abs(y(indices[t + k]) - y(vertex)) < 0.08 && Math.abs(wrap(angle(indices[t + k]) - own)) < 0.6))
    movers.push({ vertex, share, between, near })
  }
  return { hem, movers }
}

/** Brings the band level to this height. Every vertex keeps its direction from the middle of the trunk and stays on the skin. */
export function moveWaistband({ movers }: Waistband, indices: ArrayLike<number>, positions: Float32Array, height: number, middle: number): void {
  const y = (v: number) => positions[v * 3 + 1]
  const places = movers.map(({ vertex, share, between: [a, b, w], near }) => {
    const x = positions[vertex * 3], z = positions[vertex * 3 + 2] - middle, far = Math.hypot(x, z), dx = x / far, dz = z / far, up = y(vertex) + share * (height - y(a) * (1 - w) - y(b) * w)
    let closest = 0.03, place = [x, y(vertex), z + middle]
    for (const t of near) {
      // the triangle seen from the middle of the trunk: across the ray and up, with the place wanted as zero
      const corner = [0, 1, 2].map((k) => indices[t + k] * 3), q = corner.map((i) => [positions[i] * dz - (positions[i + 2] - middle) * dx, positions[i + 1] - up])
      const whole = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1])
      if (Math.abs(whole) < 1e-12) continue
      const part = [0, 1, 2].map((k) => (q[(k + 1) % 3][0] * q[(k + 2) % 3][1] - q[(k + 2) % 3][0] * q[(k + 1) % 3][1]) / whole)
      if (part.some((s) => s < -1e-6)) continue
      const spot = [0, 1, 2].map((k) => part.reduce((sum, s, c) => sum + s * positions[corner[c] + k], 0)), off = Math.abs(spot[0] * dx + (spot[2] - middle) * dz - far)
      if (off < closest) (closest = off), (place = spot)
    }
    return place
  })
  movers.forEach(({ vertex }, i) => positions.set(places[i], vertex * 3))
}
