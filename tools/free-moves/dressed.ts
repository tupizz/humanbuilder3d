/** The same clothed, skinned person in the fixed-target and transition previews. */
import type { Person } from '../../src/person/person.ts'
import { forward, skin, skinMatrices, type Pose } from '../../src/body/pose.ts'
import { rotate } from '../../src/body/quat.ts'
import { bone } from '../../src/body/skeleton.ts'
import { buildHair } from '../../src/hair/build.ts'
import { vertexNormals } from '../../src/person/part.ts'
import { painted, underHair } from '../../src/person/whole.ts'
import { data, plan, sheets } from '../levels/people.ts'
import { add, cross, normalize, scale, sub, type Vec3 } from '../../src/person/vec.ts'
import type { PreviewMesh } from '../preview/raster.ts'

const get = (v: Float32Array, i: number): Vec3 => [v[i], v[i + 1], v[i + 2]]
const shirts = [[0.04, 0.23, 0.24], [0.46, 0.16, 0.09], [0.16, 0.18, 0.36], [0.19, 0.26, 0.11]]

export function dressed(p: Person, scene: number) {
  const { shape, clothes, all, worn } = sheets(p)
  const rest = shape.measures.rest as Vec3[]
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
  return (pose: Pose) => {
    const world = forward(rest, pose), m = skinMatrices(rest, world)
    const positions = worn(pose)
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
    return { meshes, world, positions }
  }
}
