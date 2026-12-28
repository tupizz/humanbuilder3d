/** A whole person on the stage: body, head, and all that hangs on the bone of the head. */
import * as THREE from 'three/webgpu'
import type { Pose } from '../../body/pose.ts'
import { LID_REACH, LIDS, type Lid } from '../../head/base/face.ts'
import { restJoints } from '../../body/rig.ts'
import { MARK } from '../../body/skin.ts'
import type { Moves } from '../../clothes/moves.ts'
import type { Look } from '../../head/gaze.ts'
import type { LidMoves } from '../../person/whole.ts'
import { folding, skinMesh, type SkinMesh } from '../../render/bodyMesh.ts'
import { clothe, coloursOf } from '../../render/cloth.ts'
import { hairObject } from '../../render/hair.ts'
import { headMesh } from '../../render/headMesh.ts'
import { rooted } from '../../render/rooted.ts'
import { skullOf } from '../../render/light.ts'
import { skinAttributes } from '../../skin/paint.ts'
import { createLook } from '../face/look.ts'
import { tintRoots } from '../hair/wear.ts'
import type { Built } from './builder.ts'
import type { Lids } from './worker.ts'

const names = Object.keys(LIDS) as Lid[], DEG = Math.PI / 180

export interface Figure {
  object: THREE.Group
  body: SkinMesh
  /** hair of the head, brows, lashes and beard, bending with the skeleton */
  hair: THREE.Group
  /** hangs in the bone of the head, in the coordinates of the person at rest */
  skull: THREE.Group
  /** `weights` are those of the breath */
  pose(pose: Pose, weights?: Record<string, number>): void
  /** where the eyes point and how far the lids are shut; the turn of the head belongs to the pose */
  look(look: Look): void
  /** from here on the lids move with the eyes and blink */
  learn(lids: Lids): void
  /** from here on the clothes go with the pose at next to no cost */
  wear(moves: Moves): void
  dispose(): void
}

/** Who is on the stage, by seed, for the tools that measure the page. */
export type OnStage = Record<number, { built: Built; body: SkinMesh }>
const onStage = ((globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE ??= {})

export function figure(built: Built): Figure {
  const { whole, person, breaths, plan, mark, folds, hair, roots, atlas, outfit } = built, look = createLook(), skin = folding(look.skin.material), bare = skinMesh(whole.body, outfit ? mark.map((k) => (k === MARK.shirt || k === MARK.shorts ? MARK.body : k)) : mark, whole.measures, folds, whole.scale, { ...breaths })
  bare.hide(plan.hidden)
  const dressed = outfit && clothe(bare, { ...outfit, hidden: outfit.hidden.map((h, t) => h | plan.hidden[t]) }, whole.body, whole.measures, coloursOf(person.seed)), body = dressed ?? bare
  const materials = body.mesh.material as THREE.Material[]
  materials[0].dispose()
  materials[0] = skin
  for (const [name, [values, size]] of Object.entries(skinAttributes(whole.paint.body))) body.mesh.geometry.setAttribute(name, new THREE.BufferAttribute(values, size))
  // WebGPU allows eight vertex buffers, and nothing here reads this one.
  body.mesh.geometry.deleteAttribute('uv')
  const head = headMesh(whole, plan, body, skin, skinAttributes(whole.paint.head), outfit?.hidden)
  body.object.add(head.mesh)
  onStage[person.seed] = { built, body }

  const skull = new THREE.Group(), bone = body.object.getObjectByName('head')!
  body.object.updateMatrixWorld(true)
  skull.position.setFromMatrixPosition(bone.matrixWorld).negate()
  bone.add(skull)
  look.dress(skull, whole.head, whole.parts, person, whole.irisPlane, whole.size)
  for (const part of skull.children) part.frustumCulled = false
  look.skin.hold(restJoints(whole.measures))
  const grown = hairObject({ ...hair, atlas }, { skeleton: body.mesh.skeleton, bindMatrix: body.mesh.bindMatrix }, skullOf(whole.head))
  body.object.add(grown.object)
  const beard = grown.object.getObjectByName('hair-beard') as THREE.Mesh | undefined, bend = beard && rooted(beard, roots, head.offset)
  tintRoots(look, hair)
  look.skin.material.haired.value = hair.spec.top > 6 ? 1 : 0
  const balls = skull.children.filter((part) => part.name.startsWith('eye')).map((ball) => ({ ball, z: ball.position.z })), moving: THREE.Mesh[] = [], openLid = look.eyes.lid.value
  const teach = (mesh: THREE.Mesh, { position, normal }: LidMoves) => {
    // the renderer reads the moves only when it first meets a geometry
    const old = mesh.geometry, next = new THREE.BufferGeometry(), list = (moves: Record<Lid, Float32Array>) => names.map((lid) => new THREE.BufferAttribute(moves[lid], 3))
    next.setIndex(old.index)
    for (const [name, attribute] of Object.entries(old.attributes)) next.setAttribute(name, attribute)
    next.morphAttributes = { position: list(position), normal: list(normal) }
    next.morphTargetsRelative = true
    mesh.geometry = next
    old.dispose()
    mesh.updateMorphTargets()
    moving.push(mesh)
  }
  return {
    object: body.object, body, skull, hair: grown.object,
    pose(pose, weights) {
      body.pose(pose, 0, weights)
      head.follow()
      bend?.()
    },
    look({ eyes: turns, shut }) {
      balls.forEach(({ ball, z }, i) => {
        ball.rotation.set(-turns[i % 2].pitch * DEG, turns[i % 2].yaw * DEG, 0, 'YXZ')
        // A blink draws the eyeball back a little, which also keeps the dome behind the lid when the eye looks aside.
        ball.position.z = z - 0.0016 * whole.size * shut
      })
      if (!moving.length) return
      const yaw = (turns[0].yaw + turns[1].yaw) / 2, pitch = (turns[0].pitch + turns[1].pitch) / 2, open = 1 - shut
      const reach = (angle: number, way: keyof typeof LID_REACH) => Math.min(1.2, Math.max(0, angle / LID_REACH[way])) * open
      // Half-way through a blink the lid still rides on the globe instead of cutting through it.
      const weights: Record<Lid, number> = { shut, half: 4 * shut * open, up: reach(pitch, 'up'), down: reach(-pitch, 'down'), left: reach(yaw, 'left'), right: reach(-yaw, 'right') }
      for (const mesh of moving) names.forEach((lid, i) => (mesh.morphTargetInfluences![i] = weights[lid]))
      look.eyes.lid.value = openLid + 3.5 * weights.up - 4.1 * weights.down - 9.5 * shut
    },
    learn(lids) {
      teach(head.mesh, lids.skin)
      for (const [name, moves] of Object.entries(lids.parts)) teach(skull.children.find((part) => part.name === name) as THREE.Mesh, moves)
      const lashes = grown.blink(lids.lashes)
      if (lashes) moving.push(lashes)
    },
    wear: (moves) => dressed?.learn(moves),
    dispose() {
      if (onStage[person.seed]?.body === body) delete onStage[person.seed]
      for (const part of skull.children as THREE.Mesh[]) part.geometry.dispose()
      head.mesh.geometry.dispose()
      grown.dispose()
      body.dispose()
      look.dispose()
    },
  }
}
