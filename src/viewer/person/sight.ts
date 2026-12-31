/** What a person on the stage can look at: whoever watches, and the finger on the glass. */
import * as THREE from 'three/webgpu'
import { createGaze, type Feels, type Gaze, type Look, type Sight } from '../../head/gaze.ts'
import type { Head } from '../../head/head.ts'
import type { V3 } from '../../head/math.ts'
import type { Person } from '../../person/person.ts'
import type { Stage } from '../../render/stage.ts'

/** With `finger` one finger is looked at and two turn the picture. A mouse is looked at while it only passes over. */
export function createSight(stage: Stage, finger: boolean) {
  const pointer = new THREE.Vector2(), touches = new Map<number, PointerEvent>(), canvas = stage.renderer.domElement, before = { ...stage.controls.touches }
  let gaze: Gaze | undefined, eyes: V3 = [0, 1.6, 0.1], seed: number | undefined
  const over = (e: PointerEvent) => void ((e.pointerType === 'mouse' ? e.buttons === 0 : touches.has(e.pointerId) || e.type === 'pointerdown') ? touches.set(e.pointerId, e) : touches.delete(e.pointerId))
  const out = (e: PointerEvent) => void touches.delete(e.pointerId)
  const events = { pointerdown: over, pointermove: over, pointerup: out, pointercancel: out, pointerleave: out } as const
  if (finger) {
    Object.assign(stage.controls.touches, { ONE: null, TWO: THREE.TOUCH.DOLLY_ROTATE })
    for (const [name, act] of Object.entries(events)) canvas.addEventListener(name as keyof typeof events, act)
  }

  const ray = new THREE.Raycaster(), plane = new THREE.Plane(), at = new THREE.Vector3(), ahead = new THREE.Vector3()
  /** `moved` is how far the person stands from where they were built. */
  const seen = (moved: THREE.Vector3): Sight => {
    const viewer = at.copy(stage.camera.position).sub(moved).toArray() as V3
    if (touches.size !== 1) return { viewer }
    const [touch] = touches.values(), box = canvas.getBoundingClientRect()
    pointer.set(((touch.clientX - box.left) / box.width) * 2 - 1, 1 - ((touch.clientY - box.top) / box.height) * 2)
    ray.setFromCamera(pointer, stage.camera)
    // The finger is held as if a forearm in front of the face.
    at.set(...eyes).add(moved)
    ahead.subVectors(stage.camera.position, at).normalize()
    plane.setFromNormalAndCoplanarPoint(ahead, at.addScaledVector(ahead, 0.28))
    return { viewer, finger: ray.ray.intersectPlane(plane, at) ? (at.sub(moved).toArray() as V3) : undefined }
  }

  const sight = {
    /** For pictures: one look, held still. */
    held: undefined as Look | undefined,
    meet(person: Person, head: Head) {
      eyes = [0, head.eyes[0][1], head.eyes[0][2]]
      // The same person goes on with what they were doing.
      if (seed !== person.seed) gaze = createGaze(person.seed, { eyes: [head.eyes[0], head.eyes[1]], pivot: [0, head.origin[1] - 0.01, head.origin[2] - 0.022] }, Math.max(0, person.age - 40) / 40)
      seed = person.seed
    },
    advance: (delta: number, moved: THREE.Vector3, felt?: Feels): Look => sight.held ?? gaze!.advance(delta, seen(moved), felt),
    dispose() {
      for (const [name, act] of Object.entries(events)) canvas.removeEventListener(name as keyof typeof events, act)
      Object.assign(stage.controls.touches, before)
    },
  }
  return sight
}
