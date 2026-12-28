/** A whole person on the stage: body, head, and all that hangs on the bone of the head. */
import * as THREE from 'three/webgpu'
import type { Pose } from '../../body/pose.ts'
import { LID_REACH, LIDS, type Lid } from '../../head/base/face.ts'
import { restJoints } from '../../body/rig.ts'
import { bone } from '../../body/skeleton.ts'
import { MARK } from '../../body/skin.ts'
import type { Moves } from '../../clothes/moves.ts'
import type { Look } from '../../head/gaze.ts'
import type { LidMoves, Roots } from '../../person/whole.ts'
import { folding, skinMesh, type SkinMesh } from '../../render/bodyMesh.ts'
import { clothe, coloursOf, type Clothed, type Tailored } from '../../render/cloth.ts'
import { hairObject, type HairDye } from '../../render/hair.ts'
import { headMesh } from '../../render/headMesh.ts'
import { rooted } from '../../render/rooted.ts'
import { skullOf } from '../../render/light.ts'
import { skinAttributes } from '../../skin/paint.ts'
import { createLook } from '../face/look.ts'
import { tintRoots } from '../hair/wear.ts'
import type { Built } from '../../three/workshop.ts'
import type { Near } from '../../worker/near.ts'
import type { Lids } from '../../worker/people.ts'

const names = Object.keys(LIDS) as Lid[], DEG = Math.PI / 180, HEAD = bone('head')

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
  /** The same person in another shape, at once: hair and clothes only go along. It shows with the next pose. */
  reshape(near: Near, grey: number): void
  /** For the figure that takes the place of this one. `dispose` then leaves what is handed over, and comes once the new one was drawn. */
  handOver(): Left
  dispose(): void
}
/** What outlives a figure: every material, how the clothes move and how the lids do. */
export interface Left { look: ReturnType<typeof createLook>; materials: THREE.Material[]; clothes?: Tailored; hair: HairDye; lids?: Lids }

/** Puts one figure in the place of another in one picture. The old one goes once the new one was drawn, or the shaders they share would be compiled again. */
export function replace(parent: THREE.Object3D, old: Figure | undefined, next: Figure): void {
  if (old) parent.remove(old.object)
  parent.add(next.object)
  if (old) requestAnimationFrame(() => requestAnimationFrame(old.dispose))
}

/** Who is on the stage, by seed, for the tools that measure the page. */
export type OnStage = Record<number, { built: Built; body: SkinMesh }>
const onStage = ((globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE ??= {})

/** `before` comes from the figure of the same person that this one replaces. */
export function figure(built: Built, before?: Left): Figure {
  const { whole, person, breaths, plan, mark, folds, hair, roots, atlas, outfit } = built, look = before?.look ?? createLook(), skin = before ? look.skin.material : folding(look.skin.material), bare = skinMesh(whole.body, outfit ? mark.map((k) => (k === MARK.shirt || k === MARK.shorts ? MARK.body : k)) : mark, whole.measures, folds, whole.scale, { ...breaths })
  bare.hide(plan.hidden)
  // a copy, because whoever moves this person still goes by the first ones
  const measures = { ...whole.measures }
  const dressed: Clothed | undefined = outfit && clothe(bare, { ...outfit, hidden: outfit.hidden.map((h, t) => h | plan.hidden[t]) }, whole.body, measures, coloursOf(person.seed), before?.clothes), body = dressed ?? bare
  const materials = body.mesh.material as THREE.Material[]
  for (const [i, own] of (before?.materials ?? [skin]).entries()) {
    materials[i].dispose()
    materials[i] = own
  }
  for (const [name, [values, size]] of Object.entries(skinAttributes(whole.paint.body))) body.mesh.geometry.setAttribute(name, new THREE.BufferAttribute(values, size))
  // WebGPU allows eight vertex buffers, and nothing here reads this one.
  body.mesh.geometry.deleteAttribute('uv')
  const head = headMesh(whole, plan, body, skin, skinAttributes(whole.paint.head), outfit?.hidden)
  body.object.add(head.mesh)
  onStage[person.seed] = { built, body }

  const skull = new THREE.Group(), neck = body.object.getObjectByName('head')!
  body.object.updateMatrixWorld(true)
  skull.position.setFromMatrixPosition(neck.matrixWorld).negate()
  neck.add(skull)
  look.dress(skull, whole.head, whole.parts, person, whole.irisPlane, whole.size)
  for (const part of skull.children) part.frustumCulled = false
  look.skin.hold(restJoints(whole.measures))
  const grown = hairObject({ ...hair, atlas }, { skeleton: body.mesh.skeleton, bindMatrix: body.mesh.bindMatrix }, skullOf(whole.head), before?.hair)
  body.object.add(grown.object)
  const lying = (part: 'beard' | 'head', on: Roots | undefined, offset: Float32Array | undefined) => {
    const mesh = grown.object.getObjectByName(`hair-${part}`) as THREE.Mesh | undefined
    return mesh && on && offset && rooted(mesh, on, offset)
  }
  const bends = { beard: lying('beard', roots.beard, head.offset), head: lying('head', roots.head, dressed?.moved) }
  tintRoots(look, hair)
  look.skin.material.haired.value = hair.spec.top > 6 ? 1 : 0
  const balls = skull.children.filter((part) => part.name.startsWith('eye')).map((ball) => ({ ball, z: ball.position.z })), moving: THREE.Mesh[] = []
  let openLid = look.eyes.lid.value, size = whole.size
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
    if (!moving.includes(mesh)) moving.push(mesh)
  }
  let taught: Lids | undefined, kept = false
  const learn = (lids: Lids) => {
    taught = lids
    teach(head.mesh, lids.skin)
    for (const [name, moves] of Object.entries(lids.parts)) teach(skull.children.find((part) => part.name === name) as THREE.Mesh, moves)
    const lashes = grown.blink(lids.lashes)
    if (lashes && !moving.includes(lashes)) moving.push(lashes)
  }
  // the lids go on as they did until the new ones are known
  if (before?.lids) learn(before.lids)
  return {
    object: body.object, body, skull, hair: grown.object,
    pose(pose, weights) {
      body.pose(pose, 0, weights)
      head.follow()
      bends.beard?.follow()
      bends.head?.follow()
    },
    look({ eyes: turns, shut }) {
      balls.forEach(({ ball, z }, i) => {
        ball.rotation.set(-turns[i % 2].pitch * DEG, turns[i % 2].yaw * DEG, 0, 'YXZ')
        // A blink draws the eyeball back a little, which also keeps the dome behind the lid when the eye looks aside.
        ball.position.z = z - 0.0016 * size * shut
      })
      if (!moving.length) return
      const yaw = (turns[0].yaw + turns[1].yaw) / 2, pitch = (turns[0].pitch + turns[1].pitch) / 2, open = 1 - shut
      const reach = (angle: number, way: keyof typeof LID_REACH) => Math.min(1.2, Math.max(0, angle / LID_REACH[way])) * open
      // Half-way through a blink the lid still rides on the globe instead of cutting through it.
      const weights: Record<Lid, number> = { shut, half: 4 * shut * open, up: reach(pitch, 'up'), down: reach(-pitch, 'down'), left: reach(yaw, 'left'), right: reach(-yaw, 'right') }
      for (const mesh of moving) names.forEach((lid, i) => (mesh.morphTargetInfluences![i] = weights[lid]))
      look.eyes.lid.value = openLid + 3.5 * weights.up - 4.1 * weights.down - 9.5 * shut
    },
    learn,
    wear: (moves) => dressed?.learn(moves),
    reshape({ shape, hair: places, clothes, hangs }, grey) {
      Object.assign(measures, shape.measures)
      body.reshape(shape.body, shape.measures, shape.scale)
      head.reshape(shape.worn)
      const rest = restJoints(shape.measures), at = rest[HEAD]
      skull.position.set(-at[0], -at[1], -at[2])
      look.reshape(skull, shape.head, shape.parts, person, shape.size)
      look.skin.hold(rest)
      balls.forEach((one, i) => (one.z = shape.head.eyes[i % 2][2]))
      openLid = look.eyes.lid.value
      size = shape.size
      const others = { ...places }
      for (const part of ['beard', 'head'] as const) if (bends[part] && places[part]) bends[part].reshape(places[part]), delete others[part]
      grown.reshape(others, grey)
      tintRoots(look, { colors: hair.colors, spec: { ...hair.spec, grey } })
      if (clothes) dressed?.carry(clothes, hangs)
    },
    handOver() {
      kept = true
      return { look, materials: materials.splice(0), clothes: dressed?.handOver(), hair: grown.handOver(), lids: taught }
    },
    dispose() {
      if (onStage[person.seed]?.body === body) delete onStage[person.seed]
      for (const part of skull.children as THREE.Mesh[]) part.geometry.dispose()
      head.mesh.geometry.dispose()
      grown.dispose()
      body.dispose()
      if (!kept) look.dispose()
    },
  }
}
