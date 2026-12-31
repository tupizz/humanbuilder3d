/** node tools/clothes/measure.ts [body indices, comma separated] [output directory] */
import { mkdirSync, writeFileSync } from 'node:fs'
import { fold } from '../../src/body/folds.ts'
import { forward, skin, skinMatrices } from '../../src/body/pose.ts'
import { relax, relaxed } from '../../src/body/relax.ts'
import { upperRows } from '../../src/clothes/footwear.ts'
import { LAST_SHAPE, SHOE_VERTICES } from '../../src/body/shoe.ts'
import { MARK } from '../../src/body/skin.ts'
import { separate, underShorts } from '../../src/clothes/bend.ts'
import { at, everyShare } from '../../src/clothes/drape.ts'
import { legOpening, neckFold } from '../../src/clothes/finish.ts'
import { dressLayers, layerMask } from '../../src/clothes/layers.ts'
import { closeShirt, layerLevels, loadClothLevels } from '../../src/clothes/levels.ts'
import { patterns } from '../../src/clothes/middle.ts'
import { fitter, learning, moving } from '../../src/clothes/moves.ts'
import { outfit } from '../../src/clothes/outfit.ts'
import { atOnce } from '../../src/clothes/ride.ts'
import { styleOf } from '../../src/clothes/style.ts'
import { usual } from '../../src/clothes/usual.ts'
import { here } from '../../src/motion/analyse.ts'
import { neckMoves } from '../../src/person/join.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { shapeWhole } from '../../src/person/whole.ts'
import { base, cut, data, folds, mark, plan } from '../levels/people.ts'
import { bodies, outfits, sample } from './cases.ts'
import { deviation, rim } from './edges.ts'
import { collarPoses, poses } from './poses.ts'
import { gapBetween, ruler, type Hit, type Surface } from './ruler.ts'

await loadClothLevels()
const design = patterns(data, cut)
const indices = (all: Uint32Array, keep: (t: number) => boolean) => all.filter((_, i) => keep((i / 3) | 0))
const original = indices(data.worn.indices, (t) => mark[t] === MARK.shoe && (data.worn.indices[3 * t] - data.count) % SHOE_VERTICES < (LAST_SHAPE.collar + 1) * LAST_SHAPE.ring)
const names = ['top', 'neck', 'bottom', 'waist', 'sock', 'instep', 'boot', 'cuff', 'fork'] as const
type Checks = Partial<Record<(typeof names)[number], Hit>>
function measure(id: number) {
  const person = bodies[id], shape = shapeWhole(data, base, plan, person), { body, measures, scale } = shape, rest = measures.rest as Vec3[]
  const fitting = { joined: body, rest, notch: measures.heights.suprasternale }
  const ankle = rest[at('foot_l')][1], knee = rest[at('calf_l')][1]
  const area = relaxed(body.positions, body.indices, rest, scale)
  const take = process.env.HEAD_TEST ? collarPoses(measures) : poses(person, measures), film = take.filter(({ name, frame }, i) => process.env.FRAMES ? process.env.FRAMES.split(',').includes(name + frame) : !process.env.QUICK || name !== take[i + 1]?.name || frame % 6 === 0)
  const frames = film.map(({ pose, name, frame }) => {
    const world = forward(rest, pose), matrices = skinMatrices(rest, world), offset = new Float32Array(body.positions.length)
    fold(folds, world, scale, offset)
    relax(area, body.positions, body.skinIndex, body.skinWeight, matrices, offset)
    const points = (p: Float32Array, index: Uint16Array, weight: Float32Array) => skin(p, index, weight, matrices)
    const skinP = points(body.positions.map((v, i) => v + offset[i]), body.skinIndex, body.skinWeight)
    const neck = new Float32Array(shape.worn.positions.length)
    neckMoves(plan, offset, 3, neck)
    const head = points(shape.worn.positions.map((v, i) => v + neck[i]), plan.skinIndex, plan.skinWeight)
    return { pose, name, frame, offset, skinP, head, points, world, matrices }
  })
  type Edges = Record<string, number>
  const result: { outfit: number; name: string; frame: number; checks: Checks; edges: Edges }[] = []
  // Colors have no effect on geometry. Shoes and socks do not change the fit of the top and bottom.
  const footChecks = new Map<string, { checks: Checks; edges: Edges }>()
  for (const start of process.env.HEAD_TEST ? [27] : [0, 9, 18, 27]) {
    const pattern = design(styleOf(sample(id, start).clothes)), worn = outfit(pattern, body, measures)
    const { shirt, trousers, hidden } = worn, first = shirt.positions.length
    const split = worn.ankle[0] < 0 ? separate(trousers) : undefined
    const pressed = split && underShorts(body, trousers)
    const foldNeck = neckFold(worn), opening = legOpening(worn)
    const fit = fitter(worn, body, measures), move = moving(atOnce(learning(worn, body, measures, folds, scale, usual(measures, person, here))))
    const skinIndex = indices(body.indices, (t) => !hidden[t] && !plan.hidden[t] && mark[t] !== MARK.hidden && body.indices[t * 3] < data.count)
    const neckIndex = indices(plan.indices, (t) => !hidden[plan.of[t]])
    const fullShirt = closeShirt(worn)
    const high = fullShirt.filter((_, i, all) => {
      const t = i - i % 3
      return (all[t] < shirt.outer && all[t + 1] < shirt.outer && all[t + 2] < shirt.outer) || !!(shirt.band[all[t]] && shirt.band[all[t + 1]] && shirt.band[all[t + 2]])
    })
    const low = indices(worn.worn, (t) => worn.worn[3 * t] < trousers.outer && worn.worn[3 * t + 1] < trousers.outer && worn.worn[3 * t + 2] < trousers.outer)
    const pairs = outfits.slice(start, start + 9).map((_, j) => {
      const style = styleOf(sample(id, start + j).clothes), extras = design(style).layers, mask = extras && layerMask(extras, fitting)
      const leg = indices(body.indices, (t) => !hidden[t] && !mask?.[t] && mark[t] !== MARK.hidden && body.indices[t * 3] < data.count && body.positions[3 * body.indices[t * 3] + 1] < knee)
      const layers = extras ? dressLayers(extras, fitting).map((l) => {
        const list = layerLevels(l)[0]
        // Only the upper covers the foot. Ignore the lining, laces and underside of the sole.
        const rows = upperRows(style.shoe === 'boot') - 1, perSide = list.length / 2
        const shell = l.slot === 'shoes' ? indices(list, (t) => (3 * t) % perSide < (LAST_SHAPE.ring) * rows * 6 && t % (perSide / 3) % (2 * rows) < 2 * (rows - 2)) : list
        return { ...l, indices: shell, loops: rim(l, extras.sock, style.shoe === 'boot'), list }
      }) : []
      return { leg, layers, style }
    })
    for (const { name, frame, pose, skinP, offset, head, points, world, matrices } of frames) {
      const buffer = new Float32Array(first + trousers.positions.length), unknown = move(pose, buffer)
      if (unknown) {
        const exact = fit(pose, offset)
        for (let i = 0; i < buffer.length; i++) buffer[i] += unknown * (exact[i] - buffer[i])
      }
      foldNeck(buffer, pose)
      split?.(buffer.subarray(first), world.position as Vec3[], matrices)
      if (!buffer.every(Number.isFinite)) throw new Error('Non-finite cloth')
      const top = { positions: points(buffer.subarray(0, first), shirt.skinIndex, shirt.skinWeight), indices: high, rest: shirt.positions }
      const legs = { positions: points(buffer.subarray(first), trousers.skinIndex, trousers.skinWeight), indices: low, rest: trousers.positions }
      const shown = pressed ? points(pressed.map((v, i) => v + offset[i]), body.skinIndex, body.skinWeight) : skinP
      const skin = { positions: shown, indices: skinIndex, rest: body.positions }
      const { edge } = pattern.shirt
      const edges: Edges = {
        neck: deviation(top.positions, [edge.neck], top.indices),
        fold: deviation(top.positions, [edge.seam], top.indices),
        sleeves: deviation(top.positions, edge.sleeves, top.indices),
        hem: deviation(top.positions, [edge.hem], top.indices),
        legs: deviation(legs.positions, pattern.trousers.legs, legs.indices),
      }
      let fork: Hit | undefined
      if (worn.ankle[0] < 0) {
        // Measure the overlap of the two inner panels where the legs are separate.
        const side = [-1, 1].map((s) => ({ ...legs, indices: indices(low, (t) => [0, 1, 2].every((k) => {
          const v = low[t * 3 + k]
          return trousers.leg[v] === s && legs.rest[v * 3 + 1] < trousers.fork - 0.025
        })) }))
        // The two inside panels face each other. Reverse the measuring ray on the opposite leg.
        const panel = side[1], reverse = panel.indices.slice()
        for (let t = 0; t < reverse.length; t += 3) [reverse[t], reverse[t + 1]] = [reverse[t + 1], reverse[t]]
        const pair = (bone: string) => ['l', 'r'].map((s) => [...world.position[at(bone + '_' + s)]])
        fork = gapBetween(side, pair('thigh'), pair('calf')) ?? ruler({ ...panel, indices: reverse })(side[0], (v) => Math.abs(legs.rest[v * 3]) < 0.045)
        if (process.env.FORK) console.log('fork', id, name, frame, fork.mm, fork.where)
      }
      const over = ruler(top), below = ruler(legs)
      // In a squat even the lower thigh can reach the shirt. Include it
      // despite the large vertical separation of these stitches at rest.
      const lap = name === 'crouch' ? ruler(top, 0.48) : over
      const padded = start % 18 === 0 ? ruler({ ...legs, paired: true, positions: points(opening(buffer.slice(first), world.position as Vec3[]), trousers.skinIndex, trousers.skinWeight) }) : below
      const pantsLeg = start % 18 === 0 ? ruler({ ...legs, paired: true }) : below
      const face = { positions: head, rest: shape.worn.positions, indices: neckIndex }
      const trim = { ...top, indices: fullShirt }
      const torso: Checks = {
        ...(fork && { fork }),
        top: over(skin, (v) => !!shirt.under[v], [face, trim]),
        neck: over(face, (v) => shape.worn.positions[v * 3 + 1] < rest[at('neck_01')][1] + (worn.long ? 0.074 : 0.03), [skin, trim]),
        bottom: below(skin, (v) => !!trousers.under[v] || (worn.ankle[0] < 0 && body.positions[v * 3 + 1] > knee && body.positions[v * 3 + 1] < worn.hips), [trim]),
        waist: lap(legs, (v) => legs.rest[v * 3 + 1] > (name === 'crouch' ? knee : worn.relief.low), [skin, trim]),
      }
      if (process.env.HEAD_TEST) {
        const nape = (p: Float32Array) => (v: number) => p[v * 3 + 2] < 0.02 && p[v * 3 + 1] > rest[at('neck_01')][1] - 0.05 && p[v * 3 + 1] < rest[at('head')][1] - 0.023
        const rear = over({ positions: head, rest: shape.worn.positions, indices: neckIndex }, nape(shape.worn.positions))
        const shoulder = over(skin, nape(body.positions))
        console.log(id, frame, 'nape', rear.mm.toFixed(2), rear.where, 'body', shoulder.mm.toFixed(2), shoulder.where)
        result.push({ outfit: start, name, frame, checks: torso, edges })
        continue
      }
      for (const [j, { leg, layers, style }] of pairs.entries()) {
        const key = [start % 18, j, name, frame].join('/')
        const cache = footChecks.get(key)
        if (cache) {
          result.push({ outfit: start + j, name, frame, checks: { ...torso, ...cache.checks }, edges: { ...edges, ...cache.edges } })
          continue
        }
        const checks: Checks = {}, rims: Edges = {}, bareLeg = { ...skin, indices: leg }
        let shoe: Surface = { ...skin, indices: original }, sock: Surface | undefined
        for (const l of layers) {
          const rest = l.positions, q = rest.slice()
          if (l.from) everyShare(l.from, (v, b, w) => { for (let k = 0; k < 3; k++) q[v * 3 + k] += offset[b * 3 + k] * w })
          const part = { rest, positions: points(q, l.skinIndex, l.skinWeight), indices: l.indices }
          rims[l.slot] = deviation(part.positions, l.loops, l.list)
          if (l.slot === 'shoes') shoe = part
          else sock = part
        }
        const upper = ruler({ ...shoe, paired: true })
        const line = (p: Float32Array, v: number) => p[v * 3 + 1] < ankle + (style.shoe === 'boot' ? (style.short ? 0.107 : 0.051) : 0.009)
        if (sock) {
          checks.sock = ruler({ ...sock, paired: true })(bareLeg, (v) => body.positions[v * 3 + 1] < (style.sock === 'high' && style.short ? knee - 0.067 : ankle + 0.06), [shoe, legs])
          checks.instep = upper(sock, (v) => line(sock!.rest, v), [legs])
        } else checks.instep = upper(bareLeg, (v) => line(body.positions, v), [legs])
        if (!style.short) {
          const pants = style.shoe === 'plain' ? pantsLeg : padded
          if (sock) checks.cuff = pants(sock, (v) => sock!.rest[v * 3 + 1] > worn.ankle[0], [shoe])
          checks.boot = pants(shoe, (v) => shoe.rest[v * 3 + 1] > worn.ankle[0] && shoe.rest[v * 3 + 2] < 0.075)
        }
        footChecks.set(key, { checks, edges: rims })
        result.push({ outfit: start + j, name, frame, checks: { ...torso, ...checks }, edges: { ...edges, ...rims } })
      }
    }
  }
  for (const key of names) {
    const worst = result.filter((r) => r.checks[key]).sort((a, b) => b.checks[key]!.mm - a.checks[key]!.mm)[0]
    if (worst) console.log(id, key, worst.outfit, worst.name, worst.frame, worst.checks[key]!.mm.toFixed(2), worst.checks[key]!.where, result.filter((r) => (r.checks[key]?.mm ?? 0) > 0.5).length)
  }
  return result
}
export type Results = ReturnType<typeof measure>
if (import.meta.main) {
  const dir = process.argv[3] ?? 'out/measure'
  mkdirSync(dir, { recursive: true })
  for (const i of (process.argv[2]?.split(',').map(Number) ?? bodies.map((_, i) => i))) writeFileSync(dir + '/' + i + '.json', JSON.stringify(measure(i)))
}
