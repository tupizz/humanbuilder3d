/** The head on the skeleton of the body: its neck bends and folds with the skin below it. */
import * as THREE from 'three/webgpu'
import { neckMoves, neckNormals, type NeckPlan } from '../person/join.ts'
import type { Whole } from '../person/whole.ts'
import type { SkinMesh } from './bodyMesh.ts'
import { thinned } from '../levels/thin.ts'
import { stacked, type Level } from './levels.ts'
import { lidded, type Lidded, type Move } from './lidded.ts'

export interface HeadMesh {
  mesh: THREE.SkinnedMesh
  /** draws one of the three versions */
  show(level: Level): void
  /** how far the folds have moved each point, 3 per vertex, before the bones carry it */
  offset: Float32Array
  /** after the body has taken its pose */
  follow(): void
  /** from here on the lids follow `shut`, which takes how much there is of each pose */
  learn(moves: Move[]): void
  shut(weights: number[]): void
  /** the same skin in another shape */
  reshape(worn: Whole['worn']): void
}

/** `covered` tells which triangles of the body lie under the clothes. */
export function headMesh({ worn, body: joined }: Whole, plan: NeckPlan, body: SkinMesh, material: THREE.Material, attributes: Record<string, [Float32Array, number]>, covered?: Uint8Array, ontos: Uint16Array[] = []): HeadMesh {
  const geometry = new THREE.BufferGeometry(), { positions, normals } = worn, count = positions.length / 3
  const indices = Uint32Array.from(plan.indices.filter((_, i) => !covered?.[plan.of[(i / 3) | 0]])), show = stacked(geometry, [indices, ...ontos.map((onto) => thinned(indices, onto))].map((list) => [list]))
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(plan.skinIndex, 4))
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(plan.skinWeight, 4))
  for (const [name, [values, size]] of Object.entries(attributes)) geometry.setAttribute(name, new THREE.BufferAttribute(values, size))
  const live = new THREE.InterleavedBuffer(new Float32Array(count * 6), 6)
  live.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('liveOffset', new THREE.InterleavedBufferAttribute(live, 3, 0))
  geometry.setAttribute('liveNormal', new THREE.InterleavedBufferAttribute(live, 3, 3))

  const mesh = new THREE.SkinnedMesh(geometry, material)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  mesh.bind(body.mesh.skeleton, body.mesh.bindMatrix)

  const moving = [...plan.cut.keys(), ...plan.neck.map((n) => n.vertex)], offset = new Float32Array(count * 3), bent = positions.slice(), turned = normals.slice()
  let all = moving
  const under = body.live.array as Float32Array, uncut = new Float32Array(joined.normals.length)
  let seen = -1, lids: Lidded | undefined, by: Float32Array | undefined
  const write = (vertices: ArrayLike<number>) => {
    const out = live.array as Float32Array
    for (let i = 0; i < vertices.length; i++) for (let k = 0, v = vertices[i] * 3; k < 3; k++) {
      out[v * 2 + k] = offset[v + k]
      out[v * 2 + 3 + k] = turned[v + k] - normals[v + k]
    }
    // the lids come on top of what the folds do
    if (by) for (let i = 0, { points } = lids!; i < points.length; i++) for (let k = 0; k < 6; k++) out[points[i] * 6 + k] += by[i * 6 + k]
    live.needsUpdate = true
  }
  return {
    mesh, offset, show,
    reshape(next) {
      positions.set(next.positions)
      normals.set(next.normals)
      bent.set(positions)
      turned.set(normals)
      geometry.getAttribute('position').needsUpdate = geometry.getAttribute('normal').needsUpdate = true
      seen = -1
    },
    follow() {
      if (seen === body.live.version) return
      seen = body.live.version
      for (let v = 0; v < uncut.length / 3; v++) for (let k = 0; k < 3; k++) uncut[v * 3 + k] = joined.normals[v * 3 + k] + under[v * 6 + 3 + k]
      neckMoves(plan, (v, k) => under[v * 6 + k], offset)
      for (const v of moving) for (let k = v * 3; k < v * 3 + 3; k++) bent[k] = positions[k] + offset[k]
      body.object.updateMatrixWorld()
      body.mesh.skeleton.update()
      neckNormals(plan, bent, uncut, turned, body.mesh.skeleton.boneMatrices!)
      write(all)
    },
    learn(moves) {
      by = undefined
      if (lids) write(lids.points)
      lids = lidded(moves)
      all = [...new Set([...moving, ...lids.points])]
    },
    shut(weights) {
      by = lids!.mix(weights)
      write(lids!.points)
    },
  }
}
