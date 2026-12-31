/** node tools/free-moves/transition-film.ts orbit|pass|walk|box [preview | first-tick length]
 * Each frame comes from the fixed 60 Hz clock, including the second person's gait. */
import { BoxGeometry, RingGeometry, SphereGeometry, type BufferGeometry } from 'three'
import { Mind, TICK } from '../../src/human/mind.ts'
import { here } from '../../src/motion/analyse.ts'
import { measure } from '../../src/person/measure.ts'
import { createPerson } from '../../src/person/person.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { writePng } from '../preview/png.ts'
import { render, type Camera, type PreviewMesh } from '../preview/raster.ts'
import { label, sheet } from '../preview/sheet.ts'
import { dressed } from './dressed.ts'
import { film } from './film.ts'
import { box, scene } from './transitions.ts'

const orange: Vec3 = [0.89, 0.25, 0.03], ink: Vec3 = [0.04, 0.27, 0.31]
function prop(g: BufferGeometry, [x, y, z]: Vec3, color: Vec3): PreviewMesh {
  g.translate(x, y, z)
  const positions = new Float32Array(g.getAttribute('position').array)
  return { positions, indices: new Uint32Array(g.index!.array), colors: Float32Array.from(positions, (_, i) => color[i % 3]) }
}
const ring = (r: number, at: Vec3, width = 0.05) =>
  prop(new RingGeometry(r - width, r, 160).rotateX(-Math.PI / 2), at, ink)

function passer(main: Mind) {
  const p = createPerson(11), other = new Mind(p, measure(p), { at: [1.25, 0, 3], facing: Math.PI }, here), draw = dressed(p, 1)
  return (i: number, visible: boolean) => {
    if (i === 60) other.do('walk', { speed: 1.3 })
    other.tick()
    const meshes = visible ? draw(other.pose(1).pose).meshes : [], [x, , z] = main.inside(other.root.at)
    for (const { positions, normals } of meshes) {
      for (let k = 0; k < positions.length; k += 3) {
        positions[k] = x - positions[k]
        positions[k + 2] = z - positions[k + 2]
        normals![k] *= -1
        normals![k + 2] *= -1
      }
    }
    const at: Vec3 = [other.at[0], 1.42, other.at[2]]
    return { at, meshes }
  }
}

const cameras: Record<string, Camera> = {
  orbit: { azimuth: 28, elevation: 14, target: [0, 0.8, 0], span: 3.28 },
  pass: { azimuth: -66, elevation: 17, target: [0.52, 0.86, -1.1], span: 3.64 },
  walk: { azimuth: -43, elevation: 9, target: [0, 0.91, 2], span: 2.59 },
  box: { azimuth: 48, elevation: 9, target: [0, 0.9, 1.8], span: 2.48 },
}
const name = process.argv[2]
if (name !== 'orbit' && name !== 'pass' && name !== 'walk' && name !== 'box') throw Error('Choose orbit, pass, walk or box')
const { tick, mind, count } = scene(name, 3), actor = dressed(mind.person, 0)
const other = name === 'pass' ? passer(mind) : undefined
const camera = cameras[name], width = name === 'pass' ? 1136 : name === 'orbit' ? 920 : name === 'walk' ? 872 : 772, height = 438
const floor = prop(new BoxGeometry(40, 0.02, 40), [0, -0.012, 0], [0.63, 0.64, 0.66])
const at = (z: number) => mind.inside([0, 0, z])
function frame(i: number, draw: boolean) {
  const guest = other?.(i, draw), { pose, target } = tick(i, guest?.at)
  if (!draw) return
  if (name === 'box' && mind.has) throw Error('The cancelled lift took the box')
  const { meshes } = actor(pose)
  if (guest) meshes.push(...guest.meshes)
  if (name === 'orbit') meshes.push(prop(new SphereGeometry(0.092, 20, 14), mind.inside(target), orange), ring(3, at(0)))
  if (name === 'pass' || name === 'orbit') meshes.push(ring(0.46, at(0), 0.036))
  if (name === 'walk') meshes.push(ring(0.4, at(4)))
  if (name === 'box') meshes.push(prop(new BoxGeometry(...box.size), mind.inside([0, box.size[1] / 2, 3.35]), [0.52, 0.25, 0.075]))
  // Match the preview renderer's fixed shadow bias to a stage wider than one person.
  const scale = 0.55
  for (const { positions } of meshes) for (let k = 0; k < positions.length; k++) positions[k] *= scale
  meshes.push(floor)
  const picture = render(meshes, { ...camera, span: camera.span * scale, target: camera.target.map(x => x * scale) as Vec3 }, { width, height, supersample: 1, floor: false })
  const text = name === 'orbit' ? 'Point   /   3 M' : name === 'pass' ? 'Point   /   Walk 1.3 M/S' :
    name === 'walk' ? i < 115 ? 'Walk to 4 M' : 'Walk to 4 M   /   Wave' :
    i < 105 ? 'Walk' : i < 115 ? 'Take' : 'Take interrupted   /   Wave'
  label(picture, text, 16, 15, 3)
  label(picture, (i * TICK).toFixed(2) + ' S', width - 108, 15, 3)
  if (name === 'walk') label(picture, 'Z  ' + mind.at[2].toFixed(2) + ' M', 16, height - 28, 3)
  return picture
}
if (process.argv[3] === 'preview') {
  const rows = []
  for (let i = 0; i < count; i++) {
    const pic = frame(i, [87, 170, Math.floor(count / 2), count - 1].includes(i))
    if (pic) rows.push([pic])
  }
  const full = sheet(rows)
  writePng('out/check-' + name + '.png', full.width, full.height, full.rgb)
} else {
  const start = Number(process.argv[3] ?? 0), frames = Number(process.argv[4] ?? count)
  for (let i = 0; i < start; i++) frame(i, false)
  await film(frames === count ? name : name + '-' + start, frames, i => frame(start + i, true)!)
}
