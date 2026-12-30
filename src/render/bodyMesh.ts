/** A generated person as a three.js skinned mesh, and the floor marks that show it moving. */
import * as THREE from 'three/webgpu'
import { attribute, Fn, normalLocal, positionGeometry, positionLocal, skinning } from 'three/tsl'
import type { FoldData } from '../body/folds.ts'
import { relight, shoulderPatches, sumShapes, type Patch, type Shape } from '../body/live.ts'
import { restJoints } from '../body/rig.ts'
import { copied, forward, skinMatrices, type Pose } from '../body/pose.ts'
import { BONES, PARENTS } from '../body/skeleton.ts'
import { MARK } from '../body/skin.ts'
import type { JoinedPerson } from '../person/join.ts'
import type { Measures } from '../person/measure.ts'
import type { Vec3 } from '../person/vec.ts'
import { mixer } from '../three/mixer.ts'
import { thinned } from '../levels/thin.ts'
import { GRAIN, stacked, type Level } from './levels.ts'

export interface BodyMesh {
  object: THREE.Group
  /** `travelled` is taken off the root, so the person walks on the spot */
  pose(pose: Pose, travelled: number, weights: Record<string, number>): void
  /** the pose shapes of this person, which may arrive after the mesh is on screen */
  shape(shapes: Record<string, Shape>): void
  dispose(): void
}

/** Shadows are drawn by a material of the lamp, which has bent the skin without its live offset by the time it asks for this: it bends it again, with it. */
const shadowed = Fn((builder: THREE.NodeBuilder) => {
  positionLocal.assign(positionGeometry.add(attribute('liveOffset', 'vec3')))
  skinning(builder.object as THREE.SkinnedMesh)
  return positionLocal
})()

/** Adds the live offset, position and normal, before the skeleton moves them. Every material on a person goes through this. */
export function folding<T extends THREE.NodeMaterial>(material: T): T {
  material.castShadowPositionNode = shadowed
  const inherited = material.setupPosition.bind(material)
  material.setupPosition = (builder) => {
    positionLocal.addAssign(attribute('liveOffset', 'vec3'))
    normalLocal.addAssign(attribute('liveNormal', 'vec3'))
    return inherited(builder)
  }
  return material
}

function skeletonOf(rest: Vec3[]): { bones: THREE.Bone[]; move(pose: Pose, travelled: number): void; reshape(rest: Vec3[]): void } {
  const bones = BONES.map((name) => Object.assign(new THREE.Bone(), { name }))
  const put = (rest: Vec3[]) => bones.forEach((b, i) => {
    const from = PARENTS[i] < 0 ? [0, 0, 0] : rest[PARENTS[i]]
    b.position.set(rest[i][0] - from[0], rest[i][1] - from[1], rest[i][2] - from[2])
  })
  put(rest)
  bones.forEach((b, i) => PARENTS[i] >= 0 && bones[PARENTS[i]].add(b))
  const pelvis = bones[BONES.indexOf('pelvis')], stood = pelvis.position.clone()
  return {
    bones,
    move(pose, travelled) {
      pose.rotations.forEach((q, i) => bones[i].quaternion.set(q[0], q[1], q[2], q[3]))
      pelvis.position.set(stood.x + pose.translation[0], stood.y + pose.translation[1], stood.z + pose.translation[2] - travelled)
    },
    reshape(rest) {
      put(rest)
      stood.copy(pelvis.position)
    },
  }
}

export function bodyMesh(joined: JoinedPerson, cloth: Uint8Array, measures: Measures): BodyMesh {
  const geometry = new THREE.BufferGeometry()
  const bare: number[] = [], worn: number[] = []
  joined.indices.forEach((v, i) => (cloth[(i / 3) | 0] ? worn : bare).push(v))
  geometry.setIndex([...bare, ...worn])
  geometry.addGroup(0, bare.length, 0)
  geometry.addGroup(bare.length, worn.length, 1)
  geometry.setAttribute('position', new THREE.BufferAttribute(joined.positions, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(joined.normals, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(joined.uvs, 2))
  // three widens 16 bits to 32 when it uploads them, and its program key holds the type: with 16 the second person would compile again
  geometry.setAttribute('skinIndex', new THREE.Uint32BufferAttribute(joined.skinIndex, 4))
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(joined.skinWeight, 4))
  // offset and normal share one vertex buffer, so the mesh stays well inside the eight WebGPU allows
  const live = new THREE.InterleavedBuffer(new Float32Array((joined.positions.length / 3) * 6), 6)
  live.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('liveOffset', new THREE.InterleavedBufferAttribute(live, 3, 0))
  geometry.setAttribute('liveNormal', new THREE.InterleavedBufferAttribute(live, 3, 3))

  const materials = [
    folding(new THREE.MeshPhysicalNodeMaterial({ color: 0xb98a72, roughness: 0.58, sheen: 0.25, sheenColor: 0xffc9b0, sheenRoughness: 0.5 })),
    folding(new THREE.MeshStandardNodeMaterial({ color: 0x2b303b, roughness: 0.85 })),
  ]
  const mesh = new THREE.SkinnedMesh(geometry, materials)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false

  const rest = restJoints(measures), { bones, move } = skeletonOf(rest)
  const object = new THREE.Group()
  object.add(mesh, bones[0])
  object.updateMatrixWorld(true)
  mesh.bind(new THREE.Skeleton(bones))

  let shapes: Record<string, Shape> = {}, patches: Patch[] = []
  let shown = ''
  return {
    object,
    shape(next) {
      shapes = next
      patches = shoulderPatches(joined, shapes)
      shown = ''
    },
    pose(pose, travelled, weights) {
      move(pose, travelled)
      const key = Object.keys(shapes).map((name) => (weights[name] ?? 0).toFixed(3)).join()
      const raised = patches.filter((p) => p.shapes.some((name) => weights[name]))
      if (key !== shown || raised.length) {
        sumShapes(shapes, weights, live.array as Float32Array)
        if (raised.length) {
          const matrices = skinMatrices(rest, forward(rest, pose))
          for (const p of raised) relight(joined, p, weights, matrices, live.array as Float32Array)
        }
        live.needsUpdate = true
        shown = key
      }
    },
    dispose() {
      geometry.dispose()
      for (const m of materials) m.dispose()
    },
  }
}

export interface SkinMesh {
  object: THREE.Group
  mesh: THREE.SkinnedMesh
  /** offset and normal of every vertex, 6 numbers each, added before the bones move them; whatever is worn or joined reads the same */
  live: THREE.InterleavedBuffer
  /** leaves out the triangles whose entry is not zero, in the order of the data file; nothing given shows all again */
  hide(mask?: Uint8Array): void
  /** how far the last pose moved every vertex before the bones, 3 numbers each, also those that are not drawn and so not in `live` */
  whole(): Float32Array
  /** draws one of the three versions */
  show(level: Level): void
  /**
   * `travelled` is taken off the root, so the person walks on the spot; `weights` are those of the shapes.
   * As long as no point is `slack` meters from where it belongs the bones carry everything as it is; it answers whether more was done.
   */
  pose(pose: Pose, travelled: number, weights?: Record<string, number>, slack?: number): boolean
  /** The bones alone, for somebody whom nobody sees. */
  move(pose: Pose, travelled: number): void
  /** The same as `pose` without moving a bone, for a picture that needs them finer than they were left in this pose. Somebody else may have turned a bone since. */
  refine(pose: Pose, weights?: Record<string, number>, slack?: number): boolean
  /** another shape of the same skin on other joints; it shows with the next pose */
  reshape(body: Pick<JoinedPerson, 'positions' | 'normals'>, measures: Measures, scale: number): void
  dispose(): void
}

const CLAY = { color: 0xc2b5a8, roughness: 0.62 }
/** What each mark of the data file is made of; marks without an entry are skin. */
const WORN: Partial<Record<number, { color: number; roughness: number }>> = {
  [MARK.shirt]: { color: 0x9aa0a6, roughness: 0.9 },
  [MARK.shorts]: { color: 0x2b303b, roughness: 0.88 },
  [MARK.shoe]: { color: 0x35322f, roughness: 0.7 },
  [MARK.sole]: { color: 0xc9c6bf, roughness: 0.8 },
}

/** Meters that seen skin folds for each radian of the joint that turns most: measured on dressed people who walk, turn, stop and crouch, 0.038 at most. */
const CREASE = 0.0375
/** Radians that the joint which turns most turns between two poses. */
export function turned(a: Pose, b: Pose, bones?: number[]): number {
  let least = 1
  for (let i = 0; i < (bones?.length ?? a.rotations.length); i++) { const p = a.rotations[bones?.[i] ?? i], q = b.rotations[bones?.[i] ?? i]; least = Math.min(least, Math.abs(p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3])) }
  return 2 * Math.acos(least)
}

/** The learned body: bends by the rest frames of its measures and folds by the learned net. `read` are the vertices that something else goes by, drawn or not; `hidden` is what `hide` would be told first. */
export function skinMesh(joined: JoinedPerson, mark: Uint8Array, measures: Measures, folds: FoldData, scale: number, shapes: Record<string, Shape> = {}, ontos: Uint16Array[] = [], read: ArrayLike<number> = [], hidden?: Uint8Array): SkinMesh {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(joined.positions, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(joined.normals, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(joined.uvs, 2))
  geometry.setAttribute('skinIndex', new THREE.Uint32BufferAttribute(joined.skinIndex, 4))
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(joined.skinWeight, 4))
  const rest = restJoints(measures), { live, mix, only, whole, reshape } = mixer(joined, rest, folds, scale, shapes)
  geometry.setAttribute('liveOffset', new THREE.InterleavedBufferAttribute(live, 3, 0))
  geometry.setAttribute('liveNormal', new THREE.InterleavedBufferAttribute(live, 3, 3))

  const kinds = [undefined, MARK.shirt, MARK.shorts, MARK.shoe, MARK.sole], group = (k: number) => Math.max(0, kinds.indexOf(k as never))
  const materials = kinds.map((k) => folding(new THREE.MeshStandardNodeMaterial(k === undefined ? CLAY : WORN[k])))
  let show = (_: Level) => {}
  let masked: Uint8Array | null | undefined = null
  const hide = (mask?: Uint8Array) => {
    // sorting the triangles three times over takes milliseconds, and clothes hide again what was hidden for them
    if (mask === masked) return
    masked = mask
    const { indices } = joined, sizes = kinds.map(() => 0), shown = (t: number) => mark[t] !== MARK.hidden && !mask?.[t]
    for (let t = 0; t < mark.length; t++) if (shown(t)) sizes[group(mark[t])] += 3
    const lists = sizes.map((n) => new Uint32Array(n)), next = sizes.map(() => 0)
    for (let t = 0; t < mark.length; t++) if (shown(t)) {
      const g = group(mark[t])
      for (let c = 0; c < 3; c++) lists[g][next[g]++] = indices[t * 3 + c]
    }
    show = stacked(geometry, [lists, ...ontos.map((onto) => lists.map((list) => thinned(list, onto)))])
    // what is under the clothes is not worked out; a list for afar may name points that the one for close by leaves out
    only(geometry.getIndex()!.array, read)
    last = undefined
  }
  /** the pose that the folds are of, for somebody whose folds may wait */
  let last: Pose | undefined, now: Level = 0
  hide(hidden)

  const mesh = new THREE.SkinnedMesh(geometry, materials)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  const { bones, move, reshape: stretch } = skeletonOf(rest), object = new THREE.Group()
  object.add(mesh, bones[0])
  object.updateMatrixWorld(true)
  mesh.bind(new THREE.Skeleton(bones))

  const refine: SkinMesh['refine'] = (pose, weights, slack = 0) => {
    if (slack && last && turned(last, pose) * CREASE * scale < slack) return false
    last = slack ? copied(pose) : undefined
    mix(pose, weights, slack ? GRAIN[now] : 1)
    return true
  }
  return {
    object, mesh, live, hide, whole, move, refine,
    show: (level) => show((now = level)),
    pose(pose, travelled, weights, slack) {
      move(pose, travelled)
      return refine(pose, weights, slack)
    },
    reshape(body, measures, scale) {
      joined.positions.set(body.positions)
      joined.normals.set(body.normals)
      geometry.getAttribute('position').needsUpdate = geometry.getAttribute('normal').needsUpdate = true
      restJoints(measures).forEach((p, i) => p.forEach((v, k) => (rest[i][k] = v)))
      stretch(rest)
      last = undefined
      mesh.skeleton.boneInverses.forEach((m, i) => m.makeTranslation(-rest[i][0], -rest[i][1], -rest[i][2]))
      reshape(scale)
    },
    dispose() {
      geometry.dispose()
      mesh.skeleton.dispose()
      for (const m of materials) m.dispose()
    },
  }
}

/** Thin lines across the floor that pass under a walking person. */
export function floorMarks(): { object: THREE.Object3D; move(distance: number): void } {
  const spacing = 0.5
  const group = new THREE.Group()
  const material = new THREE.MeshBasicNodeMaterial({ color: 0x7d7973, transparent: true, opacity: 0.5, depthWrite: false })
  const line = new THREE.PlaneGeometry(1.5, 0.008).rotateX(-Math.PI / 2)
  for (let i = -5; i <= 5; i++) {
    const mark = new THREE.Mesh(line, material)
    mark.position.set(0, 0.0015, i * spacing)
    group.add(mark)
  }
  return { object: group, move: (distance) => (group.position.z = -(distance % spacing)) }
}
