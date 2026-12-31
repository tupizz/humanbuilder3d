/** Run "node tools/free-moves/handoff-sheets.ts capture out/before.json" on the
 * reference revision, then "node tools/free-moves/handoff-sheets.ts compare out/before.json". */
import { readFileSync, writeFileSync } from 'node:fs'
import { copied, type Pose } from '../../src/body/pose.ts'
import { bone } from '../../src/body/skeleton.ts'
import { deg, wrap } from '../../src/motion/real/legs.ts'
import { createPerson } from '../../src/person/person.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { writePng } from '../preview/png.ts'
import { render } from '../preview/raster.ts'
import { label, sheet } from '../preview/sheet.ts'
import { figure } from '../preview/subjects/learned.ts'
import { dressed } from './dressed.ts'
import { probe } from './handoff-clearance.ts'
import { front, handoff } from './handoffs.ts'
import { viewer } from './sight.ts'
import { angle } from './transitions.ts'

const scenes = {
  point: { seed: 13, change: 110, frames: [125, 126, 129, 134], joint: 'index_02_r' },
  turn: { seed: 3, change: 36, frames: [36, 86, 166, 264], joint: '' },
  crouch: { seed: 2, change: 150, frames: [188, 189, 193, 201], joint: 'pinky_01_l' },
  step: { seed: 8, change: 150, frames: [200, 204, 208, 214], joint: '' },
}
type Scene = keyof typeof scenes
const names = Object.keys(scenes) as Scene[]
function capture(order: Scene) {
  const { seed, change, frames, joint } = scenes[order], person = createPerson(seed)
  const { mind, rest, tick } = handoff(person, order === 'step' ? 'crouch' : order, change)
  const see = viewer({ rest, person }), gap = order === 'step' ? probe(figure(person), 0.2) : undefined
  const shots = []
  let last: Pose | undefined
  for (let t = 0; t <= frames.at(-1)!; t++) {
    tick(t)
    const pose = see(copied(mind.pose(1).pose), mind.pointing && mind.inside(mind.pointing))
    if (frames.includes(t)) {
      const value = gap ? gap(pose).thigh : joint ? angle(last!.rotations[bone(joint)], pose.rotations[bone(joint)]) :
        Math.abs(wrap(mind.facing - Math.atan2(front[0] - mind.at[0], front[2] - mind.at[2]))) / deg
      shots.push({ t, pose, value })
    }
    last = pose
  }
  return shots
}
function compare(order: Scene, before: ReturnType<typeof capture>) {
  const person = createPerson(scenes[order].seed), draw = dressed(person, names.indexOf(order))
  const full = order === 'turn', knee = order === 'crouch', step = order === 'step'
  return [before, capture(order)].map((shots, row) => shots.map(({ t, pose, value }) => {
    const { meshes, world } = draw(pose)
    let target: Vec3 = full ? [0, person.height / 2, 0] : [...world.position[bone(knee ? 'middle_01_l' : 'index_01_r')]]
    if (step) {
      const [x, y, z] = world.position[bone('thigh_l')]
      target = [x + 0.14, y - 0.15, z]
    }
    const camera = step ? { target, azimuth: 18, elevation: 8, span: 0.45 } :
      full ? { target, azimuth: -34, elevation: 9, span: person.height * 1.26 } :
      { target, azimuth: knee ? 65 : -92, elevation: knee ? 10 : 25, span: 0.26 }
    const frame = render(meshes, camera, { width: 392, height: full ? 514 : 364, floor: full })
    const width = frame.width, height = frame.height + 64, rgb = new Uint8Array(width * height * 3).fill(246)
    rgb.set(frame.rgb, 32 * width * 3)
    const pic = { width, height, rgb }
    label(pic, (row ? 'After' : 'Before') + ' / ' + t, 10, 9, 3)
    const metric = full ? 'Off target' : knee ? 'Pinky step' : step ? 'Thigh gap' : 'Index step'
    label(pic, metric + ' ' + value.toFixed(1) + (step ? ' mm' : ' deg'), 10, height - 24, 3)
    return pic
  }))
}

const [, , mode, file] = process.argv
if (mode === 'capture') writeFileSync(file, JSON.stringify(names.map(capture)))
else if (mode === 'compare') {
  const before = JSON.parse(readFileSync(file, 'utf8'))
  for (const name of ['point', 'turn', 'crouch'] as const) {
    const rows = compare(name, before[names.indexOf(name)])
    if (name === 'crouch') rows.push(...compare('step', before[names.indexOf('step')]))
    const pic = sheet(rows)
    writePng('out/' + name + '.png', pic.width, pic.height, pic.rgb)
  }
} else throw Error('Choose capture or compare')
