/** The line between shirt and shorts rides on vertices. This slides them along the skin of the finished person, whose shape stays. */

interface Mover {
  vertex: number
  /** how much of the way it goes along with the band */
  share: number
  /** the two vertices of the band on either side of it, and how far it is from the first to the second */
  between: [number, number, number]
  /** first corners of the triangles it may land on */
  near: Uint32Array
}

export interface Waistband {
  hem: number[]
  movers: Mover[]
}

const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI))

/** Over `reach` metres above and under the band the skin goes along less and less. */
export function waistband(indices: ArrayLike<number>, average: ArrayLike<number>, trunk: (vertex: number) => boolean, shirt: (triangle: number) => boolean, shorts: (triangle: number) => boolean, reach: number): Waistband {
  const over = new Set<number>(), under = new Set<number>(), body: number[] = []
  for (let t = 0; t < indices.length; t += 3) {
    const corners = [indices[t], indices[t + 1], indices[t + 2]]
    if (shirt(t / 3)) corners.forEach((v) => over.add(v))
    if (shorts(t / 3)) corners.forEach((v) => under.add(v))
    if (corners.every(trunk)) body.push(t)
  }
  const turn = Float64Array.from({ length: average.length / 3 }, (_, v) => Math.atan2(average[v * 3], average[v * 3 + 2])), y = (v: number) => average[v * 3 + 1], angle = (v: number) => turn[v]
  const hem = [...over].filter((v) => under.has(v)).sort((a, b) => angle(a) - angle(b)), movers: Mover[] = []
  for (const vertex of new Set(body.flatMap((t) => [indices[t], indices[t + 1], indices[t + 2]]))) {
    const own = angle(vertex), at = hem.indexOf(vertex)
    const after = hem.findIndex((v) => angle(v) > own), b = after < 0 ? 0 : after, a = (b + hem.length - 1) % hem.length, gap = wrap(angle(hem[b]) - angle(hem[a]))
    const between: Mover['between'] = at < 0 ? [hem[a], hem[b], gap ? wrap(own - angle(hem[a])) / gap : 0] : [vertex, vertex, 0]
    const far = Math.min(1, Math.abs(y(vertex) - y(between[0]) * (1 - between[2]) - y(between[1]) * between[2]) / reach), share = (1 - far) ** 2 * (1 + 2 * far)
    if (share < 1e-3) continue
    const close = body.filter((t) => {
      for (let k = t; k < t + 3; k++) if (Math.abs(y(indices[k]) - y(vertex)) < 0.08 && Math.abs(wrap(turn[indices[k]] - own)) < 0.6) return true
      return false
    })
    movers.push({ vertex, share, between, near: Uint32Array.from(close) })
  }
  return { hem, movers }
}

/** a triangle that lies wholly this far over or under a place cannot hold it, metres */
const EDGE = 1e-6

/** Brings the band level to this height. Every vertex keeps its direction from the middle of the trunk and stays on the skin. */
export function moveWaistband({ movers }: Waistband, indices: ArrayLike<number>, positions: Float32Array, height: number, middle: number): void {
  const y = (v: number) => positions[v * 3 + 1]
  const places = new Float32Array(movers.length * 3)
  movers.forEach(({ vertex, share, between: [left, right, w], near }, i) => {
    const x = positions[vertex * 3], z = positions[vertex * 3 + 2] - middle, far = Math.hypot(x, z), dx = x / far, dz = z / far, up = y(vertex) + share * (height - y(left) * (1 - w) - y(right) * w)
    let closest = 0.03, px = x, py = y(vertex), pz = z + middle
    for (let n = 0; n < near.length; n++) {
      // the triangle seen from the middle of the trunk: across the ray and up, with the place wanted as zero
      const a = indices[near[n]] * 3, b = indices[near[n] + 1] * 3, c = indices[near[n] + 2] * 3, av = positions[a + 1] - up, bv = positions[b + 1] - up, cv = positions[c + 1] - up
      if ((av > EDGE && bv > EDGE && cv > EDGE) || (av < -EDGE && bv < -EDGE && cv < -EDGE)) continue
      const au = positions[a] * dz - (positions[a + 2] - middle) * dx, bu = positions[b] * dz - (positions[b + 2] - middle) * dx, cu = positions[c] * dz - (positions[c + 2] - middle) * dx
      const whole = (bu - au) * (cv - av) - (cu - au) * (bv - av)
      if (Math.abs(whole) < 1e-12) continue
      const p = (bu * cv - cu * bv) / whole, q = (cu * av - au * cv) / whole, r = (au * bv - bu * av) / whole
      if (p < -1e-6 || q < -1e-6 || r < -1e-6) continue
      const sx = p * positions[a] + q * positions[b] + r * positions[c], sz = p * positions[a + 2] + q * positions[b + 2] + r * positions[c + 2], off = Math.abs(sx * dx + (sz - middle) * dz - far)
      if (off < closest) (closest = off), (px = sx), (py = p * positions[a + 1] + q * positions[b + 1] + r * positions[c + 1]), (pz = sz)
    }
    places[i * 3] = px
    places[i * 3 + 1] = py
    places[i * 3 + 2] = pz
  })
  movers.forEach(({ vertex }, i) => {
    for (let k = 0; k < 3; k++) positions[vertex * 3 + k] = places[i * 3 + k]
  })
}
