/** node tools/free-moves/grip-views.ts out/before out/after
 * Use the two captures from grip-skin.ts. Play all ticks at quarter speed. */
import { BoxGeometry, Quaternion } from 'three'
import { bone } from '../../src/body/skeleton.ts'
import { add, scale } from '../../src/person/vec.ts'
import { writePng } from '../preview/png.ts'
import { render, type Picture } from '../preview/raster.ts'
import { label, sheet } from '../preview/sheet.ts'
import { dressed } from './dressed.ts'
import { film } from './film.ts'
import { read, type Sample } from './grip-skin.ts'
import { subjects } from './grip.ts'
import { angle } from './transitions.ts'

const versions = process.argv.slice(2, 4).map(dir => read(dir, '2-direct'))
const draw = dressed(subjects[0].person, 0)

function view(frames: Sample[], i: number, version: number, take: boolean) {
  const { pose, box } = frames[i], joint = bone(take ? 'thumb_02_r' : 'pinky_01_r')
  if (!box) throw Error('No box in view')
  const by = angle(frames[i - 1].pose.rotations[joint], pose.rotations[joint])
  const { meshes, world } = draw(pose)
  const g = new BoxGeometry(...box.thing.size).applyQuaternion(new Quaternion(...box.turn)).translate(...box.at)
  const positions = new Float32Array(g.getAttribute('position').array)
  meshes.push({ positions, indices: new Uint32Array(g.index!.array), colors: Float32Array.from(positions, (_, k) => [0.04, 0.18, 0.23][k % 3]) })
  const target = add(scale(world.position[bone('index_01_r')], 0.6), scale(world.position[bone('ring_02_r')], 0.4))
  const camera = take ? { azimuth: -14, elevation: 36 } : { azimuth: -105, elevation: -26 }
  const { width, height, rgb } = render(meshes, { ...camera, target, span: 0.23 }, { width: 448, height: 398, supersample: 2, floor: false })
  const picture = { width, height: height + 38, rgb: new Uint8Array(width * (height + 38) * 3).fill(249) }
  picture.rgb.set(rgb, 38 * width * 3)
  label(picture, version ? 'AFTER' : 'BEFORE', 12, 11)
  label(picture, 'F' + i, 122, 11)
  label(picture, (take ? 'THUMB' : 'PINKY') + ' ' + by.toFixed(1) + ' DEG', 238, 11)
  return picture
}

for (const phase of ['take', 'put']) {
  const take = phase === 'take', start = take ? 68 : 80, end = take ? 134 : 121
  const selected = take ? [78, 90, 119, 120] : [101, 109, 113, 114]
  const clips = versions.map(v => v.filter(f => f.phase === phase)), rows: Picture[][] = [[], []]
  await film('grip-' + phase, end - start + 1, frame => {
    const i = start + frame
    return sheet([clips.map((frames, version) => {
      const picture = view(frames, i, version, take)
      if (selected.includes(i)) rows[version].push(picture)
      return picture
    })])
  }, 15)
  const page = sheet(rows)
  writePng(`out/grip-${phase}.png`, page.width, page.height, page.rgb)
}
