/** Lower-leg clearance during one second of running. Both padded shoes use
 * exactly the same trouser opening. Each separating plane gives a lower
 * bound on clearance, including the interior of each triangle. */
import { Vector3 } from 'three'
import { LAST_SHAPE } from '../../src/body/shoe.ts'
import { footwear, upperRows } from '../../src/clothes/footwear.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { ruler } from './ruler.ts'
import { fold } from '../../src/body/folds.ts'
import { forward, skin, skinMatrices } from '../../src/body/pose.ts'
import { relax, relaxed } from '../../src/body/relax.ts'
import { at, everyShare } from '../../src/clothes/drape.ts'
import { dressLayers } from '../../src/clothes/layers.ts'
import { layerLevels, loadClothLevels } from '../../src/clothes/levels.ts'
import { patterns } from '../../src/clothes/middle.ts'
import { legOpening } from '../../src/clothes/finish.ts'
import { fitter, learning, moving } from '../../src/clothes/moves.ts'
import { outfit } from '../../src/clothes/outfit.ts'
import { atOnce } from '../../src/clothes/ride.ts'
import { usual } from '../../src/clothes/usual.ts'
import { here } from '../../src/motion/analyse.ts'
import { shapeWhole } from '../../src/person/whole.ts'
import { base, cut, data, folds, plan } from '../levels/people.ts'
import { bodies } from './cases.ts'
import { poses } from './poses.ts'

function triangle(p: Float32Array, t: number[]) {
  const v = t.map((i) => new Vector3().fromArray(p, 3 * i))
  const edges = v.map((a, i) => v[(i + 1) % 3].clone().sub(a))
  const normal = edges[0].clone().cross(edges[1])
  return { t, v, edges, normal, min: v[0].clone().min(v[1]).min(v[2]), max: v[0].clone().max(v[1]).max(v[2]) }
}
function clearance(p: Float32Array, panels: number[][][], rest: Float32Array) {
  const [a, b] = panels.map((panel) => panel.map((t) => triangle(p, t)))
  let gap = Infinity, pair: number[] = []
  for (const l of a) for (const r of b) {
    let d = Math.max(l.min.x - r.max.x, r.min.x - l.max.x, l.min.z - r.max.z, r.min.z - l.max.z, l.min.y - r.max.y, r.min.y - l.max.y)
    if (d >= gap) continue
    const project = (n: Vector3) => {
      if (n.lengthSq() < 1e-20) return
      const x = l.v.map((u) => u.dot(n)), y = r.v.map((u) => u.dot(n))
      d = Math.max(d, Math.max(Math.min(...x) - Math.max(...y), Math.min(...y) - Math.max(...x)) / n.length())
    }
    project(l.normal)
    project(r.normal)
    for (const u of l.edges) for (const v of r.edges) project(u.clone().cross(v))
    if (d < gap) { gap = d; pair = [...l.t, ...r.t] }
  }
  if (gap <= 0) console.error('Crossing at rest (mm)', pair.map((v) => [0, 1, 2].map((k) => Math.round(1000 * rest[3 * v + k])).join('/')).join(' '))
  return gap * 1000
}

await loadClothLevels()
const design = patterns(data, cut)
console.log('body,frame,lower_bound_mm,trainer_mm,boot_mm,low_mm,high_mm')
for (const id of process.argv[2]?.split(',').map(Number) ?? [8, 11, 13, 15, 16]) {
  const person = bodies[id], { body, measures, scale } = shapeWhole(data, base, plan, person)
  const worn = outfit(cut, body, measures), { trousers: g, rest } = worn
  const opening = legOpening(worn), area = relaxed(body.positions, body.indices, rest, scale)
  const fit = fitter(worn, body, measures), move = moving(atOnce(learning(worn, body, measures, folds, scale, usual(measures, person, here))))
  const shoes = [false, true].map((boot) => {
    const shoe = footwear(body, rest, boot, false)
    const list = shoe.lists[0], rows = upperRows(boot) - 1
    const indices = list.filter((_, i) => i % (list.length / 2) < LAST_SHAPE.ring * rows * 6 && Math.floor(i / 3) % (list.length / 6) % (2 * rows) < 2 * (rows - 2))
    return { ...shoe, indices }
  })
  const socks = (['low', 'high'] as const).map((sock) => {
    const { layers } = design({ shoe: 'trainer', short: false, long: false, sock })
    const [knit] = dressLayers(layers!, { joined: body, rest, notch: measures.heights.suprasternale })
    return { ...knit, indices: layerLevels(knit)[0] }
  })
  const outer = worn.worn.filter((_, i, list) => {
    const t = i - i % 3
    return list[t] < g.outer && list[t + 1] < g.outer && list[t + 2] < g.outer
  })
  const panels: number[][][] = [[], []]
  for (let t = 0; t < worn.worn.length; t += 3) {
    const tri = [...worn.worn.subarray(t, t + 3)]
    if (tri.some((i) => g.positions[3 * i + 1] < rest[at('calf_l')][1])) panels[+(g.positions[3 * tri[0]] > 0)].push(tri)
  }
  for (const { pose, frame, name } of poses(person, measures, 60)) if (name === 'run') {
    const world = forward(rest, pose), matrices = skinMatrices(rest, world), offset = new Float32Array(body.positions.length)
    fold(folds, world, scale, offset)
    relax(area, body.positions, body.skinIndex, body.skinWeight, matrices, offset)
    const buffer = new Float32Array(worn.shirt.positions.length + g.positions.length), unknown = move(pose, buffer)
    if (unknown) {
      const exact = fit(pose, offset)
      for (let i = 0; i < buffer.length; i++) buffer[i] += unknown * (exact[i] - buffer[i])
    }
    const p = skin(opening(buffer.subarray(worn.shirt.positions.length), world.position as Vec3[]), g.skinIndex, g.skinWeight, matrices)
    const mm = clearance(p, panels, g.positions)
    const pants = ruler({ positions: p, indices: outer, rest: g.positions, paired: true })
    const drawn = shoes.map(({ positions: rest, indices, skinIndex, skinWeight }) =>
      ({ positions: skin(rest, skinIndex, skinWeight, matrices), indices, rest }))
    const hits = drawn.map((shoe) =>
      pants(shoe, (v) => shoe.rest[3 * v + 1] > worn.ankle[0] && shoe.rest[3 * v + 2] < 0.075))
    for (const sock of socks) {
      const rest = sock.positions, q = rest.slice()
      everyShare(sock.from!, (v, b, w) => { for (let k = 0; k < 3; k++) q[3 * v + k] += offset[3 * b + k] * w })
      hits.push(pants({ positions: skin(q, sock.skinIndex, sock.skinWeight, matrices), indices: sock.indices, rest }, (v) => rest[3 * v + 1] > worn.ankle[0], [drawn[0]]))
    }
    if (!(mm > 0 && isFinite(mm)) || hits.some((h) => h.mm > 0.5)) process.exitCode = 1
    console.log([id, frame, mm.toFixed(3), ...hits.map((h) => h.mm.toFixed(3))].join(','))
  }
}
