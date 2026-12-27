// Somebody in there: the eyes look, the lids go with them, she blinks, and the head comes after.
import * as THREE from 'three/webgpu'
import { LID_REACH, LIDS, type Built, type Expression, type Lid } from '../../head/base/face.ts'
import { createGaze, type Gaze, type Look, type Sight } from '../../head/gaze.ts'
import type { Head } from '../../head/head.ts'
import type { V3 } from '../../head/math.ts'
import type { Person } from '../../person/person.ts'
import { bendNeck } from '../../render/skin.ts'
import type { Stage } from '../../render/stage.ts'
import type { createLook } from './look.ts'

const lids = Object.keys(LIDS) as Lid[]
const DEG = Math.PI / 180

export function createLife(stage: Stage, look: ReturnType<typeof createLook>) {
  // What turns with the head hangs in `skull`, in the coordinates it was made in.
  const neck = new THREE.Group(), skull = new THREE.Group()
  neck.rotation.order = 'YXZ'
  neck.add(skull)
  const bend = bendNeck(look.skin.material)
  const pointer = new THREE.Vector2(), touches = new Map<number, PointerEvent>()
  let gaze: Gaze | undefined, eyes: V3 = [0, 1.6, 0.1], balls: THREE.Object3D[] = [], moving: THREE.Mesh[] = [], openLid = 0, seed: number | undefined

  // One finger is looked at, two turn the picture. A mouse is looked at while it only passes over.
  const canvas = stage.renderer.domElement
  const before = { ...stage.controls.touches }
  Object.assign(stage.controls.touches, { ONE: null, TWO: THREE.TOUCH.DOLLY_ROTATE })
  const over = (e: PointerEvent) => void ((e.pointerType === 'mouse' ? e.buttons === 0 : touches.has(e.pointerId) || e.type === 'pointerdown') ? touches.set(e.pointerId, e) : touches.delete(e.pointerId))
  const out = (e: PointerEvent) => void touches.delete(e.pointerId)
  const events = { pointerdown: over, pointermove: over, pointerup: out, pointercancel: out, pointerleave: out } as const
  for (const [name, act] of Object.entries(events)) canvas.addEventListener(name as keyof typeof events, act)

  const ray = new THREE.Raycaster(), plane = new THREE.Plane(), at = new THREE.Vector3(), ahead = new THREE.Vector3()
  const sight = (): Sight => {
    const viewer = stage.camera.position.toArray() as V3
    if (touches.size !== 1) return { viewer }
    const [touch] = touches.values(), box = canvas.getBoundingClientRect()
    pointer.set(((touch.clientX - box.left) / box.width) * 2 - 1, 1 - ((touch.clientY - box.top) / box.height) * 2)
    ray.setFromCamera(pointer, stage.camera)
    // The finger is held as if a forearm in front of the face.
    ahead.subVectors(stage.camera.position, at.set(...eyes)).normalize()
    plane.setFromNormalAndCoplanarPoint(ahead, at.addScaledVector(ahead, 0.28))
    return { viewer, finger: ray.ray.intersectPlane(plane, at) ? (at.toArray() as V3) : undefined }
  }

  const stop = stage.onFrame((_, delta) => {
    if (!gaze) return
    const { head, eyes: turns, shut } = life.held ?? gaze.advance(delta, sight())
    neck.rotation.set(-head.pitch * DEG, head.yaw * DEG, head.roll * DEG)
    bend.turn.value.set(head.yaw, -head.pitch, head.roll).multiplyScalar(DEG)
    balls.forEach((ball, i) => {
      ball.rotation.set(-turns[i % 2].pitch * DEG, turns[i % 2].yaw * DEG, 0, 'YXZ')
      // A blink draws the eyeball back a little, which also keeps the dome behind the lid when the eye looks aside.
      ball.position.z = eyes[2] - 0.0016 * shut
    })
    const yaw = (turns[0].yaw + turns[1].yaw) / 2, pitch = (turns[0].pitch + turns[1].pitch) / 2, open = 1 - shut
    const reach = (angle: number, way: keyof typeof LID_REACH) => Math.min(1.2, Math.max(0, angle / LID_REACH[way])) * open
    // Half-way through a blink the lid still rides on the globe instead of cutting through it.
    const weights: Record<Lid, number> = { shut, half: 4 * shut * open, up: reach(pitch, 'up'), down: reach(-pitch, 'down'), left: reach(yaw, 'left'), right: reach(-yaw, 'right') }
    for (const mesh of moving) lids.forEach((lid, i) => (mesh.morphTargetInfluences![i] = weights[lid]))
    look.eyes.lid.value = openLid + (moving.length ? 3.8 * weights.up - 4.1 * weights.down - 9.5 * shut : 0)
  })

  const life = {
    neck, skull,
    /** For pictures: one look, held still. */
    held: undefined as Look | undefined,
    /** A new head: the meshes are in `skull`, the skin beside it. */
    meet(person: Person, head: Head) {
      eyes = [0, head.eyes[0][1], head.eyes[0][2]]
      const pivot: V3 = [0, head.origin[1] - 0.01, head.origin[2] - 0.022], { go, gn } = head.landmarks
      neck.position.set(...pivot)
      skull.position.set(...pivot).negate()
      bend.pivot.value.set(...pivot)
      bend.jaw.value.set(go[1], go[2], gn[1], gn[2])
      // The same person goes on with what they were doing.
      if (seed !== person.seed) gaze = createGaze(person.seed, { eyes: [head.eyes[0], head.eyes[1]], pivot }, Math.max(0, person.age - 40) / 40)
      seed = person.seed
      balls = skull.children.filter((mesh) => mesh.name.startsWith('eye'))
      moving = []
      openLid = look.eyes.lid.value
    },
    /** A mesh that knows the poses of the lids moves with them. */
    follow: (mesh: THREE.Mesh) => void moving.push(mesh),
    /** Teaches the skin and what grows on the lids how the lids move; gives back the poses it learned from. */
    animate(surface: THREE.Mesh, make: (expression: Expression) => Built, held: Expression) {
      const poses = lids.map((lid) => make({ ...held, ...LIDS[lid] }))
      const shapes = (rest: THREE.BufferGeometry, all: Float32Array[]) => {
        const g = new THREE.BufferGeometry(), index = rest.index
        const normals = all.map((positions) => {
          g.setAttribute('position', new THREE.BufferAttribute(positions, 3))
          g.setIndex(index)
          g.computeVertexNormals()
          const { array } = g.getAttribute('normal')
          g.deleteAttribute('normal')
          return array as Float32Array
        })
        const from = (list: Float32Array[], name: string) => {
          const start = rest.getAttribute(name).array, moves = list.map((values) => values.map((v, i) => v - start[i]))
          const [shut, half] = [lids.indexOf('shut'), lids.indexOf('half')]
          moves[half] = moves[half].map((v, i) => v - moves[shut][i] / 2)
          return moves.map((values) => new THREE.BufferAttribute(values, 3))
        }
        return { position: from(all, 'position'), normal: from(normals, 'normal') }
      }
      const learn = (mesh: THREE.Mesh, all: Float32Array[]) => {
        if (all.some((p) => p.length !== mesh.geometry.getAttribute('position').array.length)) return
        const old = mesh.geometry, next = old.clone()
        next.morphAttributes = shapes(old, all)
        next.morphTargetsRelative = true
        mesh.geometry = next
        old.dispose()
        mesh.updateMorphTargets()
        moving.push(mesh)
      }
      learn(surface, poses.map((p) => p.head.positions))
      for (const mesh of skull.children as THREE.Mesh[]) {
        if (mesh.name in poses[0].parts && ['tear', 'caruncle', 'lashes'].includes(mesh.name)) learn(mesh, poses.map((p) => p.parts[mesh.name].positions))
      }
      return poses.map((p) => p.head)
    },
    dispose() {
      stop()
      for (const [name, act] of Object.entries(events)) canvas.removeEventListener(name as keyof typeof events, act)
      Object.assign(stage.controls.touches, before)
    },
  }
  return life
}
