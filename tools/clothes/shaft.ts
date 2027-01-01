/** node tools/clothes/shaft.ts. Clearance at the cut edge and visible skin through a bent boot. */
import { fold } from '../../src/body/folds.ts'
import { forward, skin, skinMatrices } from '../../src/body/pose.ts'
import { grounded } from '../../src/body/poses.ts'
import { relax, relaxed } from '../../src/body/relax.ts'
import { LAST_SHAPE } from '../../src/body/shoe.ts'
import { MARK } from '../../src/body/skin.ts'
import { at } from '../../src/clothes/drape.ts'
import { upperRows } from '../../src/clothes/footwear.ts'
import { patterns } from '../../src/clothes/middle.ts'
import { outfit } from '../../src/clothes/outfit.ts'
import { createPerson, type Person } from '../../src/person/person.ts'
import { shapeWhole } from '../../src/person/whole.ts'
import { base, cut, data, folds, mark, plan } from '../levels/people.ts'
import { bodies } from './cases.ts'
import { ruler } from './ruler.ts'

export const subjects = [createPerson(451383), createPerson(285084),
  ...[2, -2].map(legs => createPerson(7, { proportions: { legs, feet: -legs } })), ...bodies]
const design = patterns(data, cut)
export function shaft(person: Person, sock?: 'low') {
  const { body, measures, scale } = shapeWhole(data, base, plan, person)
  const { rest, hidden, layers } = outfit(design({ long: false, short: true, shoe: 'boot', sock }), body, measures)
  const boot = layers.at(-1)!, list = boot.lists[0], shin = body.positions
  const ankle = rest[at('foot_l')][1]
  const seen = body.indices.filter((_, i) => {
    const t = Math.floor(i / 3), v = body.indices[t * 3]
    return !hidden[t] && mark[t] !== MARK.hidden && v < data.count && shin[v * 3 + 1] < ankle + 0.22
  })
  const edges = new Set<number>(), n = shin.length / 3
  seen.forEach((a, i) => {
    const b = seen[i % 3 === 2 ? i - 2 : i + 1]
    if (!edges.delete(b * n + a)) edges.add(a * n + b)
  })
  const rows = upperRows(true) - 1, half = list.length / 2
  const shell = list.filter((_, i) => i % half < LAST_SHAPE.ring * rows * 6 && Math.floor(i % half / 6) % rows < rows - 2)
  const rim = [1, -1].map(side => {
    let y = 0
    for (const v of shell) if (boot.positions[3 * v] * side > 0) y = Math.max(y, boot.positions[3 * v + 1])
    return y
  })
  // The other end of the sample is an artificial crop halfway up the
  // calf. Only an edge shared with a hidden triangle is the boot cut.
  const covered = new Set<number>()
  body.indices.forEach((a, i) => {
    if (hidden[Math.floor(i / 3)]) covered.add(body.indices[i % 3 === 2 ? i - 2 : i + 1] * n + a)
  })
  const overlap = [...edges].filter(e => covered.has(e)).map(e => 3 * (e % n))
    .map(v => 1000 * (rim[+(shin[v] < 0)] - shin[v + 1]))
  const area = relaxed(shin, body.indices, rest, scale)
  const through = [-0.55, 0, 0.55].map(dorsi => {
    const leg = { leg: { dorsi } }
    const pose = grounded(measures, { l: leg, r: leg })
    const world = forward(rest, pose), matrices = skinMatrices(rest, world), offset = new Float32Array(shin.length)
    fold(folds, world, scale, offset)
    relax(area, shin, body.skinIndex, body.skinWeight, matrices, offset)
    const outer = skin(boot.positions, boot.skinIndex, boot.skinWeight, matrices)
    const inner = skin(shin.map((x, i) => x + offset[i]), body.skinIndex, body.skinWeight, matrices)
    return ruler({ positions: outer, rest: boot.positions, indices: shell, paired: true })(
      { positions: inner, rest: shin, indices: seen }, v => shin[v * 3 + 1] < rim[+(shin[v * 3] < 0)])
  })
  return { edge: overlap.length, overlap: Math.min(...overlap), through: Math.max(...through.map(t => t.mm)) }
}

if (import.meta.main) {
  console.log('seed,legs,feet,socks,edges,minimum_overlap_mm,maximum_contact_mm')
  for (const person of subjects) for (const sock of [undefined, 'low'] as const) {
    const { edge, overlap, through } = shaft(person, sock)
    console.log([person.seed, person.proportions.legs, person.proportions.feet, sock ?? 'none', edge, overlap.toFixed(3), through.toFixed(3)].join(','))
  }
}
