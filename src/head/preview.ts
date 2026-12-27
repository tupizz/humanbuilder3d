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
if (what === 'step1') save('step1-curves-first', rows([adult(1, 1), adult(2, 0)], [['mid', 0], ['mid', 35], ['mid', 90]], 420, 420))
