// node src/head/preview.ts <what> : contact sheets of heads in clay, with the shared preview renderer.
import { render, type Picture } from '../../tools/preview/raster.ts'
import { sheet } from '../../tools/preview/sheet.ts'
import { writePng } from '../../tools/preview/png.ts'
import { createPerson, type Person } from '../person/person.ts'
import { buildHeadScene } from './scene.ts'
import { clayMeshes, frameHead } from './subject.ts'

export const adult = (seed: number, sex = seed % 2) => createPerson(seed, { sex, age: 28, fat: sex ? 0.19 : 0.28 })

const SIX = ([[2, 0, 24], [1, 1, 30], [12, 0, 41], [5, 1, 48], [8, 0, 66], [3, 1, 70]] as const).map(([seed, sex, age]) => createPerson(seed, { sex, age }))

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
// study <focus...>: each region on two men and two women, bare clay, large, always the same angles and light.
const studies: Record<string, [number, number][]> = {
  head: [[0, 0], [38, 0], [90, 0]], mouth: [[0, 0], [40, 0], [90, 0]], nose: [[0, 0], [40, 0], [90, 0], [20, -40]],
  eye: [[0, 0], [40, 0], [90, 0]], ear: [[90, 0], [125, 0], [50, 0]], neck: [[0, 0], [45, 0], [90, 0]],
}
if (what === 'study') {
  const people = [1, 3, 2, 4].map((seed) => adult(seed, seed % 2))
  const scenes = people.map(buildHeadScene)
  for (const focus of process.argv.slice(3)) {
    save(`study-${focus}`, scenes.map((scene) => studies[focus].map(([azimuth, elevation]) =>
      render(clayMeshes(scene, true), { azimuth, elevation, ...frameHead(scene, focus === 'head' ? undefined : focus) }, { width: 380, height: focus === 'head' ? 450 : 360, floor: false }))))
  }
}
// parts: each feature large on six people, three of each sex and age, from two sides.
if (what === 'parts') {
  const sides: Record<string, [number, number][]> = { eye: [[0, 0], [45, 0]], nose: [[0, -15], [88, 0]], mouth: [[0, 0], [40, 0]], ear: [[90, 0], [45, 0]], neck: [[20, 0], [80, 0]] }
  const scenes = SIX.map(buildHeadScene)
  for (const focus of process.argv.slice(3)) {
    const cells = scenes.map((scene) => sides[focus].map(([azimuth, elevation]) =>
      render(clayMeshes(scene, true), { azimuth, elevation, ...frameHead(scene, focus) }, { width: 460, height: 460, floor: false })))
    save(`parts-${focus}-clay`, [0, 2, 4].map((k) => [...cells[k], ...cells[k + 1]]))
  }
}
// ages: the same four people at 20, 45 and 70, side by side.
if (what === 'ages') {
  const people: [number, number][] = [[1, 1], [2, 0], [3, 1], [4, 0]]
  for (const [name, azimuth] of [['front', 0], ['three', 38], ['profile', 90]] as const) {
    save(`ages-${name}`, people.map(([seed, sex]) => [20, 45, 70].map((age) => {
      const scene = buildHeadScene(createPerson(seed, { sex, age, fat: sex ? 0.22 : 0.3 }))
      return render(clayMeshes(scene, true), { azimuth, elevation: 0, ...frameHead(scene) }, { width: 420, height: 500, floor: false })
    })))
  }
}
