/** A whole person on the stage: body, head, and all that hangs on the bone of the head. */
import * as THREE from 'three/webgpu'
import type { Pose } from '../../body/pose.ts'
import { folding, skinMesh } from '../../render/bodyMesh.ts'
import { headMesh } from '../../render/headMesh.ts'
import { skinAttributes } from '../../skin/paint.ts'
import { createLook } from '../face/look.ts'
import type { Built } from './builder.ts'

export interface Figure {
  object: THREE.Group
  /** hangs in the bone of the head, in the coordinates of the person at rest */
  skull: THREE.Group
  pose(pose: Pose): void
  dispose(): void
}

export function figure({ whole, person, plan, mark, folds }: Built): Figure {
  const look = createLook(), skin = folding(look.skin.material), body = skinMesh(whole.body, mark, whole.measures, folds, whole.scale)
  body.hide(plan.hidden)
  const materials = body.mesh.material as THREE.Material[]
  materials[0].dispose()
  materials[0] = skin
  for (const [name, [values, size]] of Object.entries(skinAttributes(whole.paint.body))) body.mesh.geometry.setAttribute(name, new THREE.BufferAttribute(values, size))
  // WebGPU allows eight vertex buffers, and nothing here reads this one.
  body.mesh.geometry.deleteAttribute('uv')
  const head = headMesh(whole, plan, body, skin, skinAttributes(whole.paint.head))
  body.object.add(head.mesh)

  const skull = new THREE.Group(), bone = body.object.getObjectByName('head')!
  body.object.updateMatrixWorld(true)
  skull.position.setFromMatrixPosition(bone.matrixWorld).negate()
  bone.add(skull)
  look.dress(skull, whole.head, whole.parts, person, whole.irisPlane, whole.size)
  for (const part of skull.children) part.frustumCulled = false
  return {
    object: body.object, skull,
    pose(pose) {
      body.pose(pose, 0)
      head.follow()
    },
    dispose() {
      for (const part of skull.children as THREE.Mesh[]) part.geometry.dispose()
      head.mesh.geometry.dispose()
      body.dispose()
      look.dispose()
    },
  }
}
