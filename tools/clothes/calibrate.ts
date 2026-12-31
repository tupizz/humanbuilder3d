/** Reproduce the standing pose in the first wardrobe proof and measure the cloth against both inner thighs. */
import { forward, skin, skinMatrices } from '../../src/body/pose.ts'
import { MARK } from '../../src/body/skin.ts'
import { patterns } from '../../src/clothes/middle.ts'
import { outfit } from '../../src/clothes/outfit.ts'
import { here } from '../../src/motion/analyse.ts'
import { shapeWhole } from '../../src/person/whole.ts'
import { vertexNormals } from '../../src/person/part.ts'
import { base, cut, data, folds, mark, plan } from '../levels/people.ts'
import { bodies } from './cases.ts'
import { ruler } from './ruler.ts'
import { move } from '../../src/motion/moves.ts'
import { createRig } from '../../src/motion/solver.ts'
import { fold } from '../../src/body/folds.ts'
import { relax, relaxed } from '../../src/body/relax.ts'
import { wearing } from '../../src/clothes/outfit.ts'

const person = bodies[15], shape = shapeWhole(data, base, plan, person), { body, measures, scale } = shape
const cutFor = patterns(data, cut)({ long: true, short: true, sock: undefined, shoe: 'plain' })
const worn = outfit(cutFor, body, measures), { trousers, rest } = worn
const visible = body.indices.filter((v, i) => !worn.hidden[(i / 3) | 0] && mark[(i / 3) | 0] !== MARK.hidden && v < data.count)
const area = relaxed(body.positions, body.indices, rest, scale), engine = move(createRig(measures), person, here), fit = wearing(worn, body)
for (const pose of [engine.current.pose, engine.advance(1 / 60).pose]) {
  const world = forward(rest, pose), matrices = skinMatrices(rest, world), offset = new Float32Array(body.positions.length)
  fold(folds, world, scale, offset)
  relax(area, body.positions, body.skinIndex, body.skinWeight, matrices, offset)
  const skinP = skin(body.positions.map((v, i) => v + offset[i]), body.skinIndex, body.skinWeight, matrices)
  const { trousers: cloth } = fit(skinP, vertexNormals(skinP, body.indices), offset, matrices, world)
  const measure = ruler({ positions: cloth, rest: trousers.positions, indices: trousers.indices.subarray(0, trousers.outerIndices) })
  for (const side of [1, -1]) {
    const hit = measure({ positions: skinP, indices: visible, rest: body.positions }, (v) => side * body.positions[3 * v] > 0 && side * body.positions[3 * v] < 0.09 && body.positions[3 * v + 1] > 0.51 && body.positions[3 * v + 1] < 0.74)
    console.log(side, hit)
  }
}
