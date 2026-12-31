import { fold } from '../../src/body/folds.ts'
import { skin, skinMatrices, type World } from '../../src/body/pose.ts'
import { relax, relaxed } from '../../src/body/relax.ts'
import { BONES } from '../../src/body/skeleton.ts'
import { cutOut, MIDDLE, outfit, wearing } from '../../src/clothes/outfit.ts'
import { vertexNormals } from '../../src/person/part.ts'
import { createPerson } from '../../src/person/person.ts'
import { DATA, figure, FOLDS, type Figure } from '../preview/subjects/learned.ts'
import { through } from './probe.ts'

const middle = figure(createPerson(1, MIDDLE))
const cut = cutOut(middle.joined, middle.measures)

/** Test the deformed skin, shirt and trousers, including fingers. Use the offline cloth solver. */
export function sensor(f: Figure) {
  const { joined, body, rest } = f
  const worn = outfit(cut, joined, f.measures), fit = wearing(worn, joined)
  const live = new Float32Array(joined.positions.length), bent = live.slice(), bare = live.slice()
  const area = relaxed(joined.positions, joined.indices, rest, body.scale)
  const shirt = worn.shirt.indices.subarray(0, worn.shirt.outerIndices)
  const trousers = worn.trousers.indices.subarray(0, worn.trousers.outerIndices)
  const owner = Array.from({ length: live.length / 3 }, (_, v) => {
    let k = v * 4
    for (let j = k + 1; j < v * 4 + 4; j++) if (joined.skinWeight[j] > joined.skinWeight[k]) k = j
    return BONES[joined.skinIndex[k]]
  })
  const hands = ['l', 'r'].map(s => owner.flatMap((name, v) => /^(hand|thumb|index|middle|ring|pinky)/.test(name) && name.endsWith('_' + s) ? [v] : []))
  const trunk = owner.map(name => !/^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)/.test(name))
  const triangles: number[] = []
  for (let i = 0; i < joined.indices.length; i += 3) {
    const a = joined.indices[i], b = joined.indices[i + 1], c = joined.indices[i + 2]
    if (trunk[a] && trunk[b] && trunk[c]) triangles.push(a, b, c)
  }
  const skinPanels = Uint32Array.from(triangles)
  return (world: World) => {
    const m = skinMatrices(rest, world)
    fold(FOLDS, world, body.scale, live)
    relax(area, joined.positions, joined.skinIndex, joined.skinWeight, m, live)
    for (let i = 0; i < live.length; i++) bent[i] = joined.positions[i] + live[i]
    skin(bent, joined.skinIndex, joined.skinWeight, m, bare)
    const cloth = fit(bare, vertexNormals(bare, DATA.worn.indices), live, m, world)
    return hands.map(hand => ({
      skin: through(bare, hand, bare, skinPanels),
      shirt: through(bare, hand, cloth.shirt, shirt),
      trousers: through(bare, hand, cloth.trousers, trousers),
    }))
  }
}
