/** A generated person as a three.js skinned mesh, and the floor marks that show it moving. */
import * as THREE from 'three/webgpu'
import { attribute, normalLocal, positionLocal } from 'three/tsl'
import { relight, shoulderPatches, sumShapes, type Patch, type Shape } from '../body/live.ts'
import { restJoints } from '../body/rig.ts'
import { forward, skinMatrices, type Pose } from '../body/pose.ts'
import { BONES, PARENTS } from '../body/skeleton.ts'
import type { JoinedPerson } from '../person/join.ts'
import type { Measures } from '../person/measure.ts'

export interface BodyMesh {
  object: THREE.Group
  /** `travelled` is taken off the root, so the person walks on the spot */
  pose(pose: Pose, travelled: number, weights: Record<string, number>): void
  /** the pose shapes of this person, which may arrive after the mesh is on screen */
  shape(shapes: Record<string, Shape>): void
  dispose(): void
}

/** Adds the live pose offset to position and normal before the skeleton moves them. */
function folding<T extends THREE.NodeMaterial>(material: T): T {
  const inherited = material.setupPosition.bind(material)
  material.setupPosition = (builder) => {
    positionLocal.addAssign(attribute('liveOffset', 'vec3'))
    normalLocal.addAssign(attribute('liveNormal', 'vec3'))
    return inherited(builder)
  }
  return material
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
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(joined.skinIndex, 4))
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

  const rest = restJoints(measures)
  const bones = BONES.map((name) => Object.assign(new THREE.Bone(), { name }))
  bones.forEach((b, i) => {
    const p = PARENTS[i]
    const from = p < 0 ? [0, 0, 0] : rest[p]
    b.position.set(rest[i][0] - from[0], rest[i][1] - from[1], rest[i][2] - from[2])
    if (p >= 0) bones[p].add(b)
  })
  const pelvis = BONES.indexOf('pelvis')
  const pelvisRest = bones[pelvis].position.clone()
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
      pose.rotations.forEach((q, i) => bones[i].quaternion.set(q[0], q[1], q[2], q[3]))
      bones[pelvis].position.set(pelvisRest.x + pose.translation[0], pelvisRest.y + pose.translation[1], pelvisRest.z + pose.translation[2] - travelled)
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
