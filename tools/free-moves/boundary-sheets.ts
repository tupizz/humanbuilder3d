/**
 * node tools/free-moves/boundary-sheets.ts capture out/poses.json
 * Capture on each revision, then replace "capture" with the path to the first file.
 * The second path is the new capture. Both revisions use the same clothes and cameras.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { ConeGeometry, RingGeometry, SphereGeometry, type BufferGeometry } from 'three'
import { copied, type Pose } from '../../src/body/pose.ts'
import { Mind } from '../../src/human/mind.ts'
import { here } from '../../src/motion/analyse.ts'
import { deg } from '../../src/motion/real/legs.ts'
import { measure } from '../../src/person/measure.ts'
import { createPerson } from '../../src/person/person.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { writePng } from '../preview/png.ts'
import { render, type PreviewMesh } from '../preview/raster.ts'
import { label, sheet } from '../preview/sheet.ts'
import { target } from './boundaries.ts'
import { dressed } from './dressed.ts'
import { viewer } from './sight.ts'

const scenes = {
  run: [0, 36, 90, 165, 402],
  above: [0, 42, 78, 150, 285],
  redirect: [0, 22, 66, 116, 164],
  knees: [45, 78, 108, 135, 168],
}
type Scene = keyof typeof scenes
const names = Object.keys(scenes) as Scene[]
const person = (s: Scene) => createPerson(s === 'run' ? 11 : 3)

function capture(name: Scene) {
  const p = person(name), m = measure(p), a = new Mind(p, m, {}, here)
  const see = viewer({ person: p, rest: m.rest as Vec3[] })
  const to = { at: name === 'above' ? target(0, 0, 3) : target(150) }
  function tick() {
    a.tick()
    return see(copied(a.pose(1).pose), a.pointing && a.inside(a.pointing))
  }
  if (name === 'run') {
    a.do('run', { to: [0, 0, 12] })
    for (let i = 0; i < 600 && a.at[2] < 9.4; i++) tick()
    a.do('wave', {})
  } else if (name === 'knees') {
    a.do('wave', { speed: 1.3 })
    for (let i = 0; i < 117; i++) tick()
    a.do('crouch', {})
  } else a.do('point', { to })
  const frames = []
  for (let t = 0; t <= Math.max(...scenes[name]); t++) {
    if (name === 'redirect' && t === 22) to.at = target(0)
    const pose = tick()
    if (scenes[name].includes(t)) frames.push({ t, pose, facing: a.facing / deg, z: a.at[2] })
  }
  return frames
}

function marker(g: BufferGeometry, at: Vec3): PreviewMesh {
  g.translate(...at)
  const positions = new Float32Array(g.getAttribute('position').array)
  return { positions, indices: new Uint32Array(g.index!.array), colors: Float32Array.from(positions, (_, i) => [0.89, 0.25, 0.03][i % 3]) }
}
interface Shot { t: number; pose: Pose; z: number; facing: number }
function compare(name: Scene, before: Shot[], now: Shot[]) {
  const draw = dressed(person(name), names.indexOf(name))
  const rows = [0, 90].flatMap(azimuth => [before, now].map((frames, fresh) => frames.map(({ t, pose, z, facing }) => {
    const { meshes } = draw(pose)
    const above = name === 'above'
    if (above) meshes.push(marker(new SphereGeometry(0.075, 20, 12), [0, 3, 0]))
    if (name === 'run' && Math.abs(12 - z) < 1.1) meshes.push(marker(new RingGeometry(0.35, 0.4, 48).rotateX(-Math.PI / 2), [0, 0.002, 12]))
    if (name === 'redirect') {
      const angle = t < 22 ? 150 : 0
      const [x, , ahead] = target(angle, 0.63)
      const pointer = new ConeGeometry(0.1, 0.24, 3).rotateX(Math.PI / 2).scale(1, 0.12, 1).rotateY(angle * deg)
      meshes.push(marker(pointer, [x, 0.014, ahead]))
    }
    // Centre the preview floor as the runner moves. Keep the world position on the frame.
    const centre = name === 'run' ? z : name === 'knees' ? 2.77 : 0
    for (const { positions } of meshes) for (let j = 2; j < positions.length; j += 3) positions[j] -= centre
    const picture = render(meshes, {
      azimuth, elevation: above ? 4 : 10, target: [0, above ? 1.5 : name === 'run' ? 1 : 0.88, 0],
      span: above ? 3.7 : name === 'knees' ? 2.35 : 2.63,
    }, { width: 242, height: 326, supersample: 1 })
    label(picture, (fresh ? 'NOW' : 'BEFORE') + (azimuth ? ' SIDE' : ' FRONT'), 9, 9, 2)
    label(picture, (t / 60).toFixed(2) + ' S', 179, 9, 2)
    if (name === 'run') label(picture, 'Z ' + z.toFixed(2) + ' M', 9, 303, 2)
    if (name === 'redirect' || above) label(picture, 'TURN ' + Math.round(facing) + ' DEG', 9, 304, 2)
    return picture
  })))
  const result = sheet(rows)
  writePng('out/pr/' + name + '.png', result.width, result.height, result.rgb)
}

const [, , first, second] = process.argv
if (first === 'capture') writeFileSync(second, JSON.stringify(Object.fromEntries(names.map(name => [name, capture(name)]))))
else {
  const read = (path: string): Record<Scene, Shot[]> => JSON.parse(readFileSync(path, 'utf8'))
  const before = read(first), now = read(second)
  for (const name of names) compare(name, before[name], now[name])
}
