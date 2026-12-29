/** What the lifts are made and judged with: a small light box and a big heavy one, a ball for one hand. */
import type { Thing } from '../../src/motion/real/acting.ts'
import type { Vec3 } from '../../src/person/vec.ts'

export const BOXES: [Vec3, number][] = [[[0.32, 0.24, 0.24], 4], [[0.46, 0.34, 0.34], 15]]
export const box = ([size, mass]: [Vec3, number]): Thing => ({ size, mass, at: [0, 0, 0], yaw: 0, roll: 0 })
export const ball = (): Thing => ({ size: [0.07, 0.07, 0.07], mass: 0.1, at: [0, 0, 0], yaw: 0, roll: 0, round: true })
