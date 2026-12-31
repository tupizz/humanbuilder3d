/** Compare the same four orders on two revisions. Run pair.sh first.
 * node tools/free-moves/aim-film.ts sheet | <scene 0..3> [first tick] [tick count] */
import { readFileSync } from 'node:fs'
import { dressed } from './dressed.ts'
import type { Pose } from '../../src/body/pose.ts'
import { bone } from '../../src/body/skeleton.ts'
import { deg } from '../../src/motion/real/legs.ts'
import { add, dot, normalize, scale, sub, type Vec3 } from '../../src/person/vec.ts'
import { writePng } from '../preview/png.ts'
import { render, type Camera, type Picture } from '../preview/raster.ts'
import { label, sheet } from '../preview/sheet.ts'
import { figure } from '../preview/subjects/learned.ts'
import { sample } from './check.ts'
import { film } from './film.ts'
import { angle, fingertip, scenes } from './sight.ts'

const width = 408, height = 360

/** Orthographic view. Project the eye line at the depth of the fingertip.
 * A ring marks the closest point on that line. The dot is the actual skin. */
function guide(view: Picture, camera: Camera, eye: Vec3, tip: Vec3, target: Vec3, tick: number) {
  if (tick < 24 || tick >= 162) return
  const a = camera.azimuth * deg, e = camera.elevation * deg
  const project = (point: Vec3) => {
    const p = scale(sub(point, camera.target), height / camera.span)
    return [width / 2 + dot(p, [Math.cos(a), 0, -Math.sin(a)]),
      height / 2 - dot(p, [-Math.sin(a) * Math.sin(e), Math.cos(e), -Math.cos(a) * Math.sin(e)])]
  }
  function mark([x, y]: number[], radius: number, color: number[], hole = 0) {
    for (let i = -radius; i <= radius; i++) for (let j = -radius; j <= radius; j++) {
      const u = Math.round(x + i), v = Math.round(y + j), r = Math.hypot(i, j)
      if (r >= hole && r <= radius && u >= 0 && u < width && v >= 0 && v < height) view.rgb.set(color, (v * width + u) * 3)
    }
  }
  const sight = normalize(sub(target, eye)), ray = sub(tip, eye), span = dot(ray, sight)
  for (let t = 0.045; t < 1.2; t += 0.033) mark(project(add(eye, scale(sight, t))), 1, [245, 247, 255])
  if (span < 0.18) return
  const goal = project(add(eye, scale(sight, span)))
  mark(goal, 9, [24, 46, 53], 6)
  mark(goal, 8, [255, 255, 255], 6)
  mark(project(tip), 5, [39, 32, 30])
  mark(project(tip), 3, [255, 184, 55])
  label(view, angle(ray, sight).toFixed(1) + ' DEG', 12, 12, 3)
}

function comparison(scene: number) {
  const [index, target] = scenes[scene], p = sample[index], f = figure(p), h = p.height
  const side = target[0] < 0 ? 'r' : 'l', sign = side === 'l' ? 1 : -1
  const read = fingertip(f, side), draw = dressed(p, scene)
  const versions: Pose[][] = ['before', 'after'].map(tag => JSON.parse(readFileSync('out/' + tag + index + '.json', 'utf8')))
  const bearing = Math.atan2(target[0], target[2]) / deg, pitch = Math.atan2(target[1] - h * 0.93, Math.hypot(target[0], target[2])) / deg
  const cameras: Camera[] = [
    { azimuth: 0, elevation: 2, target: [0.05 * sign * h, h * 0.712, 0], span: h * 0.86 },
    { azimuth: 90 * sign, elevation: 1, target: [0, h * 0.712, 0.13 * h], span: h * 0.86 },
    { azimuth: bearing + 180 - 32 * sign, elevation: 9 - pitch, target: [0.12 * h * Math.sin(bearing * deg), h * 0.86, 0.12 * h * Math.cos(bearing * deg)], span: h * 0.54 },
  ]
  return (tick: number) => versions.map((poses, version) => {
    const { world, positions, meshes } = draw(poses[tick])
    const tip = read(positions.body), eye = world.position[bone('eye_' + side)]
    return cameras.map((camera, j) => {
      const pic = render(meshes, camera, { width, height, supersample: arg === 'sheet' ? 2 : 1, floor: false })
      if (j === 0) label(pic, version ? 'After' : 'Before', 12, 12, 3)
      if (j === 1) label(pic, h.toFixed(2) + ' M   ' + (tick / 60).toFixed(2) + ' S', 12, 12, 2)
      if (j === 2) guide(pic, camera, eye, tip, target, tick)
      return pic
    })
  })
}

const arg = process.argv[2]
if (arg === 'sheet' || arg === 'preview') {
  const rows = []
  for (let i = 0; i < scenes.length; i++) {
    const take = comparison(i)
    const holds = take(120)
    if (arg === 'preview') {
      const pic = sheet(holds)
      writePng('out/view-' + i + '.png', pic.width, pic.height, pic.rgb)
    } else {
      const row = [holds[0][1], holds[1][1], holds[0][2], holds[1][2]]
      for (const [j, picture] of row.entries()) label(picture, j % 2 ? 'After' : 'Before', 315, 12, 3)
      rows.push(row)
    }
  }
  if (rows.length) {
    const pic = sheet(rows)
    writePng('out/pr/aim.png', pic.width, pic.height, pic.rgb)
  }
} else {
  const take = comparison(Number(arg)), start = Number(process.argv[3] ?? 0)
  const length = Number(process.argv[4] ?? 240)
  const name = 'aim-' + arg + (length === 240 ? '' : '-' + start)
  await film(name, length, i => sheet(take(start + i)))
}
