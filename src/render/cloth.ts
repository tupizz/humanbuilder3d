/** Shirt and trousers on a person: fitted on the processor when a pose bends them anew and carried by the bones until then, with folds, stitching and knit in the shading. */
import * as THREE from 'three/webgpu'
import { atan, attribute, faceDirection, float, Fn, mix, normalView, positionView, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl'
import { forward, skin, skinMatrices, type Pose } from '../body/pose.ts'
import { BONES } from '../body/skeleton.ts'
import type { Garment } from '../clothes/drape.ts'
import { wearing, type Outfit } from '../clothes/outfit.ts'
import { BREAK, HIGH, SEAM, STILL, WIDE, type Live, type Relief } from '../clothes/relief.ts'
import type { JoinedPerson } from '../person/join.ts'
import { vertexNormals } from '../person/part.ts'
import { createRng } from '../person/rng.ts'
import type { Measures } from '../person/targets.ts'
import type { Vec3 } from '../person/vec.ts'
import type { SkinMesh } from './bodyMesh.ts'

type F = THREE.Node<'float'>
type V3 = THREE.Node<'vec3'>

const SHIRTS = [0xb9bfc2, 0x66756b, 0x8a5b50, 0x54677f, 0xc4b69e, 0x74616e], TROUSERS = [0x38445a, 0x45464a, 0x6e6252]
/** What this person took from the wardrobe. */
export function coloursOf(seed: number): { shirt: number; trousers: number } {
  const rng = createRng(seed, 'wardrobe'), one = (from: number[]) => from[Math.floor(rng.next() * from.length)]
  return { shirt: one(SHIRTS), trousers: one(TROUSERS) }
}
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
/** `shareAt` for a shader, with numbers that change from frame to frame. */
function living() {
  const arms = uniform(new THREE.Vector4(...STILL.slice(0, 4))), sides = uniform(new THREE.Vector4(...STILL.slice(4)))
  const left = (at: V3) => smoothstep(-0.05, 0.05, at.x), of = (a: F, b: F, t: F) => mix(b, a, t) as F
  return {
    pit: (at: V3, axis: number) => { const front = smoothstep(-0.04, 0.04, at.z.sub(axis)) as F; return of(of(arms.x as F, arms.y as F, front), of(arms.z as F, arms.w as F, front), left(at) as F) },
    waist: (at: V3) => of(sides.x as F, sides.y as F, left(at) as F),
    shoe: (at: V3) => of(sides.z as F, sides.w as F, left(at) as F),
    set(live: Live) { arms.value.set(live[0], live[1], live[2], live[3]); sides.value.set(live[4], live[5], live[6], live[7]) },
  }
}
type Living = ReturnType<typeof living>
function folded({ heights, low, high, axis }: Relief, live: Living): { height: Height; dispose(): void } {
  const map = new THREE.DataTexture(Uint16Array.from(heights, THREE.DataUtils.toHalfFloat), WIDE, HIGH, THREE.RGFormat, THREE.HalfFloatType)
  map.wrapS = THREE.RepeatWrapping
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  const height: Height = (at, edge, trunk) => {
    const both = texture(map, vec2(atan(at.x, at.z.sub(axis)).div(TURN).add(0.5), at.y.sub(low).div(high - low))).level(float(0))
    return both.x.mul(live.pit(at, axis)).add(both.y.mul(live.waist(at))).mul(trunk).add(stitched(at, edge, trunk)) as F
  }
  return { height, dispose: () => map.dispose() }
}
const broken = ([hem, ankle, foot]: Vec3, live: Living): Height => (at, edge, trunk) => {
  const q = at.y.sub(hem + BREAK.up).add(at.x.abs().sub(foot).mul(BREAK.tilt)).div(BREAK.width), below = q.add(1.6)
  return smoothstep(-0.02, 0.05, at.z.sub(ankle)).mul(BREAK.depth).mul(q.mul(q).negate().exp().sub(below.mul(below).div(-0.8).exp().mul(0.7))).mul(live.shoe(at)).add(stitched(at, edge, trunk)) as F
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

function sheet(g: Garment, indices: Uint32Array, material: THREE.Material, skeleton: THREE.Skeleton) {
  const geometry = new THREE.BufferGeometry(), count = g.positions.length / 3
  const position = new THREE.BufferAttribute(new Float32Array(g.positions), 3).setUsage(THREE.DynamicDrawUsage), normal = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', position)
  geometry.setAttribute('normal', normal)
  geometry.setAttribute('rest', new THREE.BufferAttribute(new Float32Array(g.positions), 3))
  // distance to the hem, share of the trunk, and whether it is the outer side
  geometry.setAttribute('cut', new THREE.BufferAttribute(Float32Array.from({ length: count * 3 }, (_, i) => { const v = (i / 3) | 0; return i % 3 === 0 ? g.fromEdge[v] : i % 3 === 1 ? 1 - THREE.MathUtils.smoothstep(g.arm[v] ?? 0, 0.1, 0.5) : +(v < g.outer) }), 3))
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(g.skinIndex, 4))
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(g.skinWeight, 4))
  geometry.setIndex(new THREE.BufferAttribute(indices, 1))
  const mesh = new THREE.SkinnedMesh(geometry, material)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  mesh.bind(skeleton, new THREE.Matrix4())
  return {
    mesh,
    move(posed: Float32Array) {
      position.array.set(posed)
      vertexNormals(posed, g.indices, normal.array as Float32Array<ArrayBuffer>)
      position.needsUpdate = normal.needsUpdate = true
    },
  }
}

/** The bones that bend cloth; how the hands hold and where the head turns leaves it alone. */
const BENDING = [...BONES.keys()].filter((i) => i && !/^(neck|head|hand|thumb|index|middle|ring|pinky)/.test(BONES[i]))
/** The cosine of half a degree: one that a joint turns before the cloth is fitted again. In between it goes with the bones, less than a millimetre off. */
const SAME = Math.cos(Math.PI / 360), BREATH = 0.2
const alike = (a: Pose, b: Pose) => BENDING.every((i) => { const p = a.rotations[i], q = b.rotations[i]; return Math.abs(p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3]) > SAME })

/** The body with its clothes on, the skin beneath them left out; it is used and disposed like the bare one. */
export function clothe(body: SkinMesh, worn: Outfit, joined: JoinedPerson, measures: Measures, colors = { shirt: SHIRTS[0], trousers: TROUSERS[0] }): SkinMesh {
  const live = living(), folds = folded(worn.relief, live), materials = [woven(colors.shirt, folds.height), woven(colors.trousers, broken(worn.ankle, live))]
  // the bones of the body, counted from the pose the cloth was fitted in
  const skeleton = new THREE.Skeleton(body.mesh.skeleton.bones, body.mesh.skeleton.bones.map(() => new THREE.Matrix4()))
  const shirt = sheet(worn.shirt, worn.shirt.indices, materials[0], skeleton), trousers = sheet(worn.trousers, worn.worn, materials[1], skeleton)
  const fit = wearing(worn, joined), rest = measures.rest as Vec3[], count = joined.positions.length, one = new THREE.Vector3(1, 1, 1)
  const offset = new Float32Array(count), bent = new Float32Array(count), skinned = new Float32Array(count), normals = new Float32Array(count)
  body.object.add(shirt.mesh, trousers.mesh)
  body.hide(worn.hidden)
  let last: { pose: Pose; weights: Record<string, number> } | undefined
  return {
    ...body,
    pose(pose, travelled, weights = {}) {
      body.pose(pose, travelled, weights)
      if (last && alike(last.pose, pose) && Object.keys(weights).every((k) => Math.abs(weights[k] - (last!.weights[k] ?? 0)) < BREATH)) return
      last = { pose: { ...pose, rotations: pose.rotations.slice() }, weights: { ...weights } }
      const offsets = body.live.array, world = forward(rest, pose), matrices = skinMatrices(rest, world)
      for (let i = 0, v = 0; i < count; i += 3, v += 6) for (let k = 0; k < 3; k++) bent[i + k] = joined.positions[i + k] + (offset[i + k] = offsets[v + k])
      skin(bent, joined.skinIndex, joined.skinWeight, matrices, skinned)
      vertexNormals(skinned, joined.indices, normals)
      const q = fit(skinned, normals, offset, matrices, world)
      live.set(q.folds)
      shirt.move(q.shirt)
      trousers.move(q.trousers)
      skeleton.boneInverses.forEach((m, i) => m.compose(new THREE.Vector3(...world.position[i]), new THREE.Quaternion(...world.rotation[i]), one).invert())
    },
    dispose() {
      body.dispose()
      skeleton.dispose()
      folds.dispose()
      for (const s of [shirt, trousers]) s.mesh.geometry.dispose()
      for (const m of materials) m.dispose()
    },
  }
}
