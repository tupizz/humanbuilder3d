/** Side silhouette of each leg, following the femur as it swings. Distances in mm. */
import { at } from '../../src/clothes/drape.ts'
import { cross, dot, normalize, sub, type Vec3 } from '../../src/person/vec.ts'
import { descent, fitting } from './sections.ts'

export const shapes = ['8', '13', '15', '16']
export function shortsProfile({ worn: { trousers: g, shirt }, J, low, high }: ReturnType<ReturnType<typeof fitting>>, left: boolean) {
  const side = left ? 1 : -1, suffix = left ? '_l' : '_r'
  const hip = J[at('thigh' + suffix)], down = normalize(sub(J[at('calf' + suffix)], hip))
  const forward = normalize(cross(down, sub(J[at('thigh_l')], J[at('thigh_r')])))
  // The turn where the waistband ends is under the shirt. Stop only
  // where an actual shirt triangle covers the outline in side view.
  const normal = cross(forward, down)
  const cloth = Array.from({ length: shirt.outer }, (_, v) => {
    const a = sub([high[v * 3], high[v * 3 + 1], high[v * 3 + 2]], hip)
    return [dot(a, down) * 1000, dot(a, forward) * 1000, side * dot(a, normal)]
  })
  function covered(h: number, z: number, d: number) {
    for (let i = 0; i < shirt.outerIndices; i += 3) {
      const a = cloth[shirt.indices[i]], b = cloth[shirt.indices[i + 1]], c = cloth[shirt.indices[i + 2]]
      if (h > a[0] && h > b[0] && h > c[0]) continue
      const x = b[0] - a[0], y = b[1] - a[1], u = c[0] - a[0], v = c[1] - a[1]
      const det = x * v - y * u
      if (Math.abs(det) < 1e-6) continue
      const r = ((h - a[0]) * v - (z - a[1]) * u) / det
      const t = ((z - a[1]) * x - (h - a[0]) * y) / det
      if (r >= 0 && t >= 0 && r + t <= 1 && a[2] + r * (b[2] - a[2]) + t * (c[2] - a[2]) >= d) return true
    }
    return false
  }
  const axis = new Float32Array(g.outer), depth = new Float32Array(g.outer), distance = new Float32Array(g.outer)
  let top = -Infinity, back = Infinity
  for (let i = 0; i < g.outer; i++) {
    const p: Vec3 = [low[3 * i], low[3 * i + 1], low[3 * i + 2]]
    const delta = sub(p, hip)
    distance[i] = side * dot(delta, normal)
    axis[i] = 1000 * dot(delta, down)
    depth[i] = 1000 * dot(delta, forward)
    if (side * g.leg[i] < 0) continue
    top = Math.max(top, depth[i])
    back = Math.min(back, depth[i])
  }
  const ring = g.hems!.find((vs) => vs.every((v) => g.leg[v] === side))!
  const ends = [1, -1].map((s) => {
    const last = ring.reduce((a, b) => s * depth[a] > s * depth[b] ? a : b)
    return { at: axis[last], value: s * depth[last] }
  })
  // Slice triangle edges at 20 mm stations. Measure the two outlines
  // separately since the back of the hem can ride up in a squat.
  const traces = ends.map((end, index) => {
    const sign = index ? -1 : 1
    const trace = [end.value]
    for (let h = end.at - 20; h >= 0; h -= 20) {
      let far = -Infinity, d = 0
      for (let i = 0; i < g.outerIndices; i++) {
        const a = g.indices[i], b = g.indices[i % 3 === 2 ? i - 2 : i + 1]
        if (axis[a] > h || axis[b] <= h || side * (g.leg[a] + g.leg[b]) < 0) continue
        const w = (h - axis[a]) / (axis[b] - axis[a])
        const value = sign * (depth[a] + w * (depth[b] - depth[a]))
        if (value > far) {
          far = value
          d = distance[a] + w * (distance[b] - distance[a])
        }
      }
      if (covered(h, sign * far, d)) break
      trace.push(far)
    }
    return trace
  })
  const angles = traces.map((values) => {
    const turns = values.slice(1).map((v, i) => Math.atan2(v - values[i], 20))
    return turns.slice(1).map((q, i) => Math.abs(q - turns[i]) * 180 / Math.PI)
  })
  const widest = top - back, rim = ends[0].value + ends[1].value
  return { ratio: rim / widest, rim, widest, corner: Math.max(...angles.flat()), traces, angles, ends }
}

/** Rear profile in the side view and at oblique angles. The inflated
 * corners of a hem can hide behind the seat in a strict side view. */
export function rearFlare({ worn: { trousers: g }, J, low }: ReturnType<ReturnType<typeof fitting>>, left: boolean) {
  const side = left ? 1 : -1, suffix = left ? '_l' : '_r'
  const hip = J[at('thigh' + suffix)], down = normalize(sub(J[at('calf' + suffix)], hip))
  const front = normalize(cross(down, sub(J[at('thigh_l')], J[at('thigh_r')])))
  const across = cross(front, down), ring = g.hems!.find(vs => vs.every(v => g.leg[v] === side))!
  const axis = new Float32Array(g.outer), back = axis.slice(), out = axis.slice()
  for (let v = 0; v < g.outer; v++) {
    const d = sub([low[3 * v], low[3 * v + 1], low[3 * v + 2]], hip)
    axis[v] = dot(d, down)
    back[v] = -dot(d, front)
    out[v] = dot(d, across) * side
  }
  let peak = -Infinity
  for (const angle of [-45, -30, -15, 0, 15, 30, 45]) {
    const c = Math.cos(angle * Math.PI / 180), s = Math.sin(angle * Math.PI / 180)
    const depth = (v: number) => back[v] * c + out[v] * s
    const end = ring.reduce((a, b) => depth(a) > depth(b) ? a : b)
    const h = axis[end] - 0.04
    let far = -Infinity
    for (let i = 0; i < g.outerIndices; i++) {
      const a = g.indices[i], b = g.indices[i % 3 === 2 ? i - 2 : i + 1]
      if (axis[a] > h || axis[b] <= h || side * (g.leg[a] + g.leg[b]) < 0) continue
      const t = (h - axis[a]) / (axis[b] - axis[a])
      far = Math.max(far, depth(a) + t * (depth(b) - depth(a)))
    }
    peak = Math.max(peak, 1000 * (depth(end) - far))
  }
  return peak
}

if (import.meta.main && process.argv[2] === 'flare') {
  console.log('body,action,frame,side,flare_mm')
  const subject = descent('15', 12), fit = fitting(subject, true)
  for (const { name, frame, pose } of subject.all) {
    if (!['walk', 'run', 'stairs'].includes(name)) continue
    const worn = fit(pose)
    for (const left of [true, false]) console.log([15, name, frame, left ? 'L' : 'R', rearFlare(worn, left).toFixed(3)].join(','))
  }
} else if (import.meta.main) {
  console.log('body,action,frame,side,widest_mm,rim_mm,ratio,corner_deg')
  for (const id of process.argv.slice(2).length ? process.argv.slice(2) : shapes) {
    const subject = descent(id, 12), fit = fitting(subject, true)
    for (const { name, frame, pose } of subject.all) {
      if (!['stop', 'walk', 'crouch'].includes(name)) continue
      const sample = fit(pose)
      for (const left of [true, false]) {
        const { widest, rim, ratio, corner, traces, angles, ends } = shortsProfile(sample, left)
        console.log([id, name, frame, left ? 'L' : 'R', ...[widest, rim, ratio, corner].map((v) => v.toFixed(3))].join(','))
        if (process.env.DETAIL && left && (name === 'stop' || frame === 30 || frame === subject.down.at(-1)!.frame)) {
          for (const [i, row] of traces.entries()) console.error(id, name, i, Math.round(ends[i].at), row.map(Math.round).join('/'), 'turn', angles[i].map(Math.round).join('/'))
        }
        if (!(ratio >= 0.8 && corner <= 15)) process.exitCode = 1
      }
    }
  }
}
