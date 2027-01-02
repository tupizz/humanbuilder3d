import type { Vector3 } from 'three/webgpu'

/**
 * Moves the camera and its target from a picture that is taken from `was` meters to one taken from `now` meters around `goal`.
 * The visitor keeps their side, and their own zoom in the new picture. Returns how far the camera is.
 */
export function refit(camera: Vector3, target: Vector3, goal: Vector3, was: number, now: number): number {
  camera.sub(target).multiplyScalar(now / was).add(goal)
  target.copy(goal)
  return camera.distanceTo(target)
}
