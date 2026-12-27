// node src/head/preview.ts <what> : contact sheets of heads in clay, with the shared preview renderer.
import { render, type Picture } from '../../tools/preview/raster.ts'
import { sheet } from '../../tools/preview/sheet.ts'
import { writePng } from '../../tools/preview/png.ts'
import { createPerson, type Person } from '../person/person.ts'
import { buildHeadScene } from './scene.ts'
import { clayMeshes, frameHead } from './subject.ts'

export const adult = (seed: number, sex = seed % 2) => createPerson(seed, { sex, age: 28, fat: sex ? 0.19 : 0.28 })

function rows(people: Person[], shots: [string | undefined, number, number?][], width: number, height: number): Picture[][] {
  return people.map((person) => {
    const scene = buildHeadScene(person)
    const meshes = clayMeshes(scene)
    return shots.map(([focus, azimuth, elevation = 0]) =>
      render(meshes, { azimuth, elevation, ...frameHead(scene, focus) }, { width, height, floor: false }))
  })
}

function save(name: string, grid: Picture[][]) {
  const picture = sheet(grid)
  writePng(`out/${name}.png`, picture.width, picture.height, picture.rgb)
}

const what = process.argv[2] ?? 'quick'
if (what === 'quick') save('quick', rows([adult(1, 1), adult(2, 0)], [[undefined, 0], [undefined, 38], [undefined, 90], [undefined, 150]], 450, 520))
if (what === 'close') save('close', rows([adult(1, 1), adult(2, 0)], [['eye', 0], ['nose', 0], ['nose', 45], ['mouth', 25], ['ear', 90]], 420, 420))
if (what === 'check') save('check', rows([adult(1, 1), adult(2, 0)], [['neck', 0], ['neck', 90], ['ear', 150], ['nose', 20, -30], [undefined, 180]], 420, 420))
// study: one region or the whole head on two men and two women, bare clay, always the same angles and light.
if (what === 'study') {
  const focus = process.argv[3]
  const people = [1, 3, 2, 4].map((seed) => adult(seed, seed % 2))
  save(`study-${focus ?? 'head'}`, people.map((person) => {
    const scene = buildHeadScene(person)
    return [0, 38, 90].map((azimuth) => render(clayMeshes(scene, true), { azimuth, elevation: 0, ...frameHead(scene, focus) }, { width: 320, height: focus ? 320 : 390, floor: false }))
  }))
}
