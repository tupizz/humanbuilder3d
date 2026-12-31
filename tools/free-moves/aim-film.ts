/** Compare the same four orders on two revisions. Run pair.sh first.
 * node tools/free-moves/aim-film.ts sheet | <scene 0..3> [first tick] [tick count] */
import { readFileSync } from 'node:fs'
import { forward, skin, skinMatrices, type Pose } from '../../src/body/pose.ts'
import { rotate } from '../../src/body/quat.ts'
import { bone } from '../../src/body/skeleton.ts'
import { buildHair } from '../../src/hair/build.ts'
import { deg } from '../../src/motion/real/legs.ts'
import { vertexNormals } from '../../src/person/part.ts'
import { add, cross, dot, normalize, scale, sub, type Vec3 } from '../../src/person/vec.ts'
import { painted, underHair } from '../../src/person/whole.ts'
import { data, plan, sheets } from '../levels/people.ts'
import { writePng } from '../preview/png.ts'
import { render, type Camera, type Picture, type PreviewMesh } from '../preview/raster.ts'
import { label, sheet } from '../preview/sheet.ts'
import { figure } from '../preview/subjects/learned.ts'
import { sample } from './check.ts'
import { film } from './film.ts'
import { angle, fingertip, scenes } from './sight.ts'

const width = 408, height = 360
const get = (v: Float32Array, i: number): Vec3 => [v[i], v[i + 1], v[i + 2]]
const shirts = [[0.04, 0.23, 0.24], [0.46, 0.16, 0.09], [0.16, 0.18, 0.36], [0.19, 0.26, 0.11]]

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
  const [index, target] = scenes[scene], p = sample[index], f = figure(p), { rest } = f, h = p.height
  const side = target[0] < 0 ? 'r' : 'l', sign = side === 'l' ? 1 : -1
  const read = fingertip(f, side), { shape, clothes, all, worn } = sheets(p)
  const hair = buildHair(p, shape.head, underHair(plan, shape, clothes))
  const { paint, parts, head } = painted(data, plan, p, shape, hair.strands.head)
  const colour = (points: Float32Array, rgb: number[]) => Float32Array.from(points, (_, i) => rgb[i % 3])
  const colors = { body: paint.body.color, head: paint.head.color, shirt: colour(all.shirt.positions, shirts[scene]), trousers: colour(all.trousers.positions, [0.056, 0.064, 0.09]) }
  // The CPU preview expands each hair ribbon once, in the tangent plane of the scalp.
  const locks = (['head', 'brows', 'beard'] as const).map(part => {
    const r = hair.parts[part], points = r.positions.slice(), colors = colour(points, hair.colors[part])
    for (let i = 0, j = 0; i < points.length; i += 3, j += 4) {
      const across = normalize(cross(get(r.mass, j), get(r.tangents, i)))
      points.set(add(get(points, i), scale(across, r.hair[j] * 0.8)), i)
      for (let k = 0; k < 3; k++) colors[i + k] *= 0.55 + 0.5 * r.mass[j + 3]
    }
    return { r, points, colors }
  })
  const eyes = parts.cornea, whites = colour(eyes.positions, [0.58, 0.55, 0.51])
  for (let i = 0; i < eyes.positions.length; i += 3) {
    const point = get(eyes.positions, i), [x, y, z] = sub(point, head.eyes[point[0] > 0 ? 0 : 1])
    if (z > 0 && Math.hypot(x, y) < 0.006) whites.set([0.022, 0.014, 0.009], i)
  }
  const versions: Pose[][] = ['before', 'after'].map(tag => JSON.parse(readFileSync('out/' + tag + index + '.json', 'utf8')))
  const bearing = Math.atan2(target[0], target[2]) / deg, pitch = Math.atan2(target[1] - h * 0.93, Math.hypot(target[0], target[2])) / deg
  const cameras: Camera[] = [
    { azimuth: 0, elevation: 2, target: [0.05 * sign * h, h * 0.712, 0], span: h * 0.86 },
    { azimuth: 90 * sign, elevation: 1, target: [0, h * 0.712, 0.13 * h], span: h * 0.86 },
    { azimuth: bearing + 180 - 32 * sign, elevation: 9 - pitch, target: [0.12 * h * Math.sin(bearing * deg), h * 0.86, 0.12 * h * Math.cos(bearing * deg)], span: h * 0.54 },
  ]
  return (tick: number) => versions.map((poses, version) => {
    const pose = poses[tick], world = forward(rest, pose), m = skinMatrices(rest, world)
    const positions = worn(pose), tip = read(positions.body), eye = world.position[bone('eye_' + side)]
    const meshes: PreviewMesh[] = (['body', 'head', 'shirt', 'trousers'] as const).map(part => ({
      positions: positions[part], indices: all[part].indices, colors: colors[part],
    }))
    const pupil = eyes.positions.slice()
    for (let i = 0; i < pupil.length; i += 3) {
      const which = pupil[i] > 0 ? 0 : 1, centre = head.eyes[which]
      const v = rotate(pose.rotations[bone(which ? 'eye_r' : 'eye_l')], sub(get(pupil, i), centre))
      const k = bone('head')
      pupil.set(add(world.position[k], rotate(world.rotation[k], sub(add(centre, v), rest[k]))), i)
    }
    meshes.push({ positions: pupil, indices: eyes.indices, colors: whites })
    for (const { r, points, colors } of locks) meshes.push({ positions: skin(points, r.skinIndex, r.skinWeight, m), indices: r.indices, colors })
    for (const mesh of meshes) mesh.normals = vertexNormals(mesh.positions, mesh.indices)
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
