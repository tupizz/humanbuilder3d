/** Shirt and trousers on a person: fitted on the processor frame by frame, with folds, stitching and knit in the shading. */
import * as THREE from 'three/webgpu'
import { atan, attribute, faceDirection, float, Fn, mix, normalView, positionView, smoothstep, texture, vec2, vec3 } from 'three/tsl'
import { forward, skin, skinMatrices } from '../body/pose.ts'
import type { Garment } from '../clothes/drape.ts'
import { wearing, type Outfit } from '../clothes/outfit.ts'
import { BREAK, HIGH, SEAM, WIDE, type Relief } from '../clothes/relief.ts'
import type { JoinedPerson } from '../person/join.ts'
import { vertexNormals } from '../person/part.ts'
import type { Measures } from '../person/targets.ts'
import type { Vec3 } from '../person/vec.ts'
import type { SkinMesh } from './bodyMesh.ts'

type F = THREE.Node<'float'>
type V3 = THREE.Node<'vec3'>

export const SHIRT = 0xb9bfc2, TROUSERS = 0x38445a
const TURN = 2 * Math.PI

/** The shaded normal for a surface raised by a height whose change across the screen is known (Mikkelsen 2010). */
const raised = Fn(([dx, dy]: [F, F]) => {
  const across = positionView.dFdx(), up = positionView.dFdy(), r1 = up.cross(normalView), r2 = normalView.cross(across), det = across.dot(r1).mul(faceDirection)
  return det.abs().mul(normalView).sub(det.sign().mul(dx.mul(r1).add(dy.mul(r2)))).normalize()
})

/** Height of the cloth over its triangles, metres, at a place at rest and `edge` metres from the nearest seamed hem. */
type Height = (at: V3, edge: F, trunk: F) => F
const stitched: Height = (_, edge) => {
  const d = edge.sub(SEAM).div(0.0016)
  return d.mul(d).negate().exp().mul(-0.0011).add(smoothstep(SEAM - 0.002, SEAM + 0.001, edge).oneMinus().mul(0.0004)) as F
}
function folded({ heights, low, high, axis }: Relief): { height: Height; dispose(): void } {
  const map = new THREE.DataTexture(Uint16Array.from(heights, THREE.DataUtils.toHalfFloat), WIDE, HIGH, THREE.RedFormat, THREE.HalfFloatType)
  map.wrapS = THREE.RepeatWrapping
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  const height: Height = (at, edge, trunk) => texture(map, vec2(atan(at.x, at.z.sub(axis)).div(TURN).add(0.5), at.y.sub(low).div(high - low))).level(float(0)).x.mul(trunk).add(stitched(at, edge, trunk)) as F
  return { height, dispose: () => map.dispose() }
}
const broken = ([hem, ankle, foot]: Vec3): Height => (at, edge, trunk) => {
  const q = at.y.sub(hem + BREAK.up).add(at.x.abs().sub(foot).mul(BREAK.tilt)).div(BREAK.width), below = q.add(1.6)
  return smoothstep(-0.02, 0.05, at.z.sub(ankle)).mul(BREAK.depth).mul(q.mul(q).negate().exp().sub(below.mul(below).div(-0.8).exp().mul(0.7))).add(stitched(at, edge, trunk)) as F
}

function woven(color: number, height: Height): THREE.MeshPhysicalNodeMaterial {
  const material = new THREE.MeshPhysicalNodeMaterial({ color, roughness: 0.92, side: THREE.DoubleSide, sheen: 0.35, sheenRoughness: 0.55, sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35) })
  material.specularIntensity = 0.5
  const at = attribute<'vec3'>('rest', 'vec3'), cut = attribute<'vec3'>('cut', 'vec3'), edge = cut.x, trunk = cut.y
  const here = height(at, edge, trunk).toVar()
  const step = (d: 'dFdx' | 'dFdy') => height(at.add(at[d]()) as V3, edge.add(edge[d]()) as F, trunk.add(trunk[d]()) as F).sub(here) as F
  // the turned-in cloth has no relief
  material.normalNode = mix(normalView, raised(step('dFdx'), step('dFdy')) as V3, cut.z).normalize()
  // threads far finer than a pixel only make the shade a little uneven, and less so from far away
  const thread = at.mul(TURN / 0.0016), near = smoothstep(0.0003, 0.0009, at.fwidth().length()).oneMinus()
  material.colorNode = vec3(...new THREE.Color(color).toArray()).mul(float(1).sub(thread.x.add(thread.z).sin().mul(thread.y.sin()).mul(0.06).mul(near)))
  return material
}

function sheet(g: Garment, indices: Uint32Array, material: THREE.Material) {
  const geometry = new THREE.BufferGeometry(), count = g.positions.length / 3
  const position = new THREE.BufferAttribute(new Float32Array(g.positions), 3).setUsage(THREE.DynamicDrawUsage), normal = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', position)
  geometry.setAttribute('normal', normal)
  geometry.setAttribute('rest', new THREE.BufferAttribute(new Float32Array(g.positions), 3))
  // distance to the hem, share of the trunk, and whether it is the outer side
  geometry.setAttribute('cut', new THREE.BufferAttribute(Float32Array.from({ length: count * 3 }, (_, i) => { const v = (i / 3) | 0; return i % 3 === 0 ? g.fromEdge[v] : i % 3 === 1 ? 1 - THREE.MathUtils.smoothstep(g.arm[v] ?? 0, 0.1, 0.5) : +(v < g.outer) }), 3))
  geometry.setIndex(new THREE.BufferAttribute(indices, 1))
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  return {
    mesh,
    move(posed: Float32Array) {
      position.array.set(posed)
      vertexNormals(posed, g.indices, normal.array as Float32Array<ArrayBuffer>)
      position.needsUpdate = normal.needsUpdate = true
    },
  }
}

/** The body with its clothes on, the skin beneath them left out; it is used and disposed like the bare one. */
export function clothe(body: SkinMesh, worn: Outfit, joined: JoinedPerson, measures: Measures, colors = { shirt: SHIRT, trousers: TROUSERS }): SkinMesh {
  const folds = folded(worn.relief), materials = [woven(colors.shirt, folds.height), woven(colors.trousers, broken(worn.ankle))]
  const shirt = sheet(worn.shirt, worn.shirt.indices, materials[0]), trousers = sheet(worn.trousers, worn.worn, materials[1])
  const object = new THREE.Group(), fit = wearing(worn, joined), rest = measures.rest as Vec3[], count = joined.positions.length
  const offset = new Float32Array(count), bent = new Float32Array(count), skinned = new Float32Array(count), normals = new Float32Array(count)
  object.add(shirt.mesh, trousers.mesh)
  body.object.add(object)
  body.hide(worn.hidden)
  let shown = ''
  return {
    ...body,
    pose(pose, travelled) {
      body.pose(pose, travelled)
      object.position.z = -travelled
      const key = `${pose.translation}|${pose.rotations}`
      if (key === shown) return
      shown = key
      const live = body.live.array, world = forward(rest, pose), matrices = skinMatrices(rest, world)
      for (let i = 0, v = 0; i < count; i += 3, v += 6) for (let k = 0; k < 3; k++) bent[i + k] = joined.positions[i + k] + (offset[i + k] = live[v + k])
      skin(bent, joined.skinIndex, joined.skinWeight, matrices, skinned)
      vertexNormals(skinned, joined.indices, normals)
      const q = fit(skinned, normals, offset, matrices, world)
      shirt.move(q.shirt)
      trousers.move(q.trousers)
    },
    dispose() {
      body.dispose()
      folds.dispose()
      for (const s of [shirt, trousers]) s.mesh.geometry.dispose()
      for (const m of materials) m.dispose()
    },
  }
}
