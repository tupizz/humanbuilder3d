/**
 * node tools/free-moves/orbit-sheet.ts capture out/old.json
 * Repeat for out/new.json, then pass both paths in chronological order.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { SphereGeometry } from 'three'
import { copied, type Pose } from '../../src/body/pose.ts'
import { Mind, TICK } from '../../src/human/mind.ts'
import { here } from '../../src/motion/analyse.ts'
import { deg } from '../../src/motion/real/legs.ts'
import { measure } from '../../src/person/measure.ts'
import { createPerson } from '../../src/person/person.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { writePng } from '../preview/png.ts'
import { render } from '../preview/raster.ts'
import { label, sheet } from '../preview/sheet.ts'
import { target } from './boundaries.ts'
import { dressed } from './dressed.ts'
import { viewer } from './sight.ts'

const people = [3, 19], seconds = [5.5, 9, 12.5, 16.5]
const orbit = (t: number) => target(-180 - t * 1.3 / (3 * deg))
type Frame = { pose: Pose; at: Vec3; second: number }
function capture(seed: number) {
  const p = createPerson(seed), m = measure(p), a = new Mind(p, m, {}, here)
  const see = viewer({ person: p, rest: m.rest as Vec3[] })
  const frames: Frame[] = [], to = { at: orbit(0) }
  a.do('point', { to })
  for (let t = 0; t <= seconds.at(-1)! * 60; t++) {
    to.at = orbit(t * TICK)
    a.tick()
    const at = a.inside(to.at), pose = see(copied(a.pose(1).pose), at)
    if (seconds.includes(t / 60)) frames.push({ pose, at, second: t / 60 })
  }
  return frames
}

const [, , first, second] = process.argv
if (first === 'capture') writeFileSync(second, JSON.stringify(people.map(capture)))
else {
  const files: Frame[][][] = [first, second].map(path => JSON.parse(readFileSync(path, 'utf8')))
  const rows = people.flatMap((seed, i) => {
    const draw = dressed(createPerson(seed), i)
    return [0, 90].flatMap(azimuth => files.map((file, fresh) => file[i].map(({ pose, at, second }) => {
      const { meshes } = draw(pose)
      const ball = new SphereGeometry(0.095, 24, 16).translate(...at)
      const positions = new Float32Array(ball.getAttribute('position').array)
      meshes.push({ positions, indices: new Uint32Array(ball.index!.array), colors: Float32Array.from(positions, (_, j) => [1, 0.13, 0.02][j % 3]) })
      const picture = render(meshes, {
        azimuth, elevation: 5, target: [0.4 * at[0], 0.97, 0.4 * at[2]], span: 2.36,
      }, { width: 334, height: 221 })
      label(picture, (fresh ? 'NOW' : 'BEFORE') + ' / ' + seed + (azimuth ? ' SIDE' : ' FRONT'), 10, 10, 2)
      label(picture, second.toFixed(1) + ' S', 272, 10, 2)
      return picture
    })))
  })
  const result = sheet(rows)
  writePng('out/pr/orbit.png', result.width, result.height, result.rgb)
}
