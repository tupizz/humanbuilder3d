// node src/head/pictures.ts : every clay picture of the report, in out/.
import { render, type Picture } from '../../tools/preview/raster.ts'
import { label, sheet } from '../../tools/preview/sheet.ts'
import { writePng } from '../../tools/preview/png.ts'
import { createPerson, type Person } from '../person/person.ts'
import { buildHeadScene, type HeadScene } from './scene.ts'
import { clayMeshes, frameHead } from './subject.ts'

export const TWELVE = Array.from({ length: 12 }, (_, i) => createPerson(i + 1, { sex: i % 2 }))

function shot(scene: HeadScene, focus: string | undefined, azimuth: number, width: number, height: number, edges = false): Picture {
  return render(clayMeshes(scene), { azimuth, elevation: 0, ...frameHead(scene, focus) }, { width, height, edges, floor: false })
}

function save(name: string, cells: Picture[], columns: number) {
  const rows = Array.from({ length: Math.ceil(cells.length / columns) }, (_, i) => cells.slice(i * columns, (i + 1) * columns))
  const picture = sheet(rows)
  writePng(`out/${name}.png`, picture.width, picture.height, picture.rgb)
}

const describePerson = (p: Person) => `${p.sex ? 'M' : 'F'} ${p.age} F${Math.round(p.fat * 100)}`

const scenes = TWELVE.map(buildHeadScene)
for (const [name, azimuth] of [['front', 0], ['three', 38], ['profile', 90]] as const) {
  save(`twelve-clay-${name}`, scenes.map((scene, i) => {
    const cell = shot(scene, undefined, azimuth, 360, 440)
    label(cell, describePerson(TWELVE[i]), 8, 8, 2)
    return cell
  }), 4)
}
const [woman, man] = [scenes[0], scenes[1]]
save('large-clay', [shot(man, undefined, 25, 780, 1100)], 1)
save('close-clay', [man, woman].flatMap((s) => [shot(s, 'eye', 0, 500, 500), shot(s, 'nose', 30, 500, 500), shot(s, 'mouth', 15, 500, 500), shot(s, 'ear', 90, 500, 500)]), 4)
save('edge-flow', [shot(man, undefined, 0, 600, 750, true), shot(man, undefined, 40, 600, 750, true), shot(man, undefined, 90, 600, 750, true)], 3)
save('edge-flow-close', [shot(man, 'eye', 0, 600, 600, true), shot(man, 'mid', 20, 600, 600, true), shot(man, 'ear', 90, 600, 600, true)], 3)
save('step1-curves-first', [man, woman].flatMap((s) => [0, 35, 90].map((a) => shot(s, 'mid', a, 420, 420))), 3)
save('back', [shot(man, undefined, 150, 500, 600), shot(man, undefined, 180, 500, 600), shot(man, 'neck', 90, 500, 600)], 3)
