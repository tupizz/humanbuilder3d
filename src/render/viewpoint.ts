import type { PerspectiveCamera, Vector3 } from 'three/webgpu'
import { LENS } from './light.ts'

/** How much higher than what it looks at the camera stands, for each meter it is away. */
export const RISE = 0.07

/** The lens for a picture that shows this many meters from top to bottom. */
export const lensOf = (height: number): keyof typeof LENS => (height < 0.8 ? 'face' : height < 2.7 ? 'person' : 'group')

/** How far away the camera shows `height` meters from top to bottom, and no fewer than `width` from side to side. */
export const distanceTo = (height: number, width: number, { fov, aspect }: Pick<PerspectiveCamera, 'fov' | 'aspect'>): number =>
  Math.max(height, width / aspect) / (2 * Math.tan((fov * Math.PI) / 360))

/** Puts the camera that far from `target`, on the side `azimuth` in radians: 0 looks at whoever faces +Z from the front. */
export const standAt = (camera: Vector3, target: Vector3, azimuth: number, distance: number): Vector3 =>
  camera.set(target.x + Math.sin(azimuth) * distance, target.y + distance * RISE, target.z + Math.cos(azimuth) * distance)
