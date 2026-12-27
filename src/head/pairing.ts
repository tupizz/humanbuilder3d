// node src/head/pairing.ts <round> : the test of difference in form. Twelve new people in bare clay, from
// the front (numbered) and from three quarters (lettered) in other order. The key goes elsewhere.
import { mkdirSync, writeFileSync } from 'node:fs'
import { render } from '../../tools/preview/raster.ts'
import { label, sheet } from '../../tools/preview/sheet.ts'
import { writePng } from '../../tools/preview/png.ts'
import { createPerson } from '../person/person.ts'
import { createRng } from '../person/rng.ts'
import { buildHeadScene } from './scene.ts'
import { clayMeshes, frameHead } from './subject.ts'

const round = Number(process.argv[2] ?? 1)
const random = createRng(round, 'face.pairing')

const shuffled = <T>(list: T[]) => {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random.next() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

// Six of each sex, two young, two middle aged and two old among them.
const ages: [number, number][] = [[20, 32], [40, 54], [65, 80]]
const people = shuffled(
  [0, 1].flatMap((sex) => ages.flatMap(([from, to]) => [0, 1].map(() => ({ sex, age: Math.round(from + random.next() * (to - from)) })))),
).map((p, i) => createPerson(round * 100 + i, p))

const scenes = people.map(buildHeadScene)
const cells = (azimuth: number) => scenes.map((scene) =>
  render(clayMeshes(scene, true), { azimuth, elevation: 0, ...frameHead(scene) }, { width: 360, height: 430, floor: false }))

const save = (name: string, order: number[], mark: (i: number) => string, azimuth: number) => {
  const all = cells(azimuth)
  const placed = order.map((person, i) => {
    label(all[person], mark(i), 10, 10, 4)
    return all[person]
  })
  const picture = sheet([0, 4, 8].map((k) => placed.slice(k, k + 4)))
  writePng(`out/pairing/${round}/${name}.png`, picture.width, picture.height, picture.rgb)
}

mkdirSync(`out/pairing/${round}`, { recursive: true })
mkdirSync('out/pairing-keys', { recursive: true })
const front = shuffled(people.map((_, i) => i)), three = shuffled(people.map((_, i) => i))
save('front', front, (i) => String(i + 1), 0)
save('three-quarter', three, (i) => 'ABCDEFGHIJKL'[i], 38)
const key = front.map((person, i) => ({
  front: i + 1,
  threeQuarter: 'ABCDEFGHIJKL'[three.indexOf(person)],
  sex: people[person].sex ? 'man' : 'woman',
  age: people[person].age,
}))
writeFileSync(`out/pairing-keys/${round}.json`, JSON.stringify(key, null, 1))
