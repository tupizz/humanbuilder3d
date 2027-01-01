/**
 * Anatomical angles to bone rotations: the only place that knows how one becomes the other.
 * Angles are radians. Rest is the contract's rest pose; an absent angle keeps the limb neutral
 * (arms hanging, legs straight), not at rest.
 */
import type { Measures } from '../person/measure.ts'
import type { Side } from './frames.ts'
import { learnedRotations } from './learnedJoints.ts'
import { mul, rx, ry, rz, type Quat } from './quat.ts'

export interface Trunk { flex?: number; side?: number; twist?: number }

export interface Arm {
  /** forward raise of the upper arm; abd is the sideways raise; rot turns it inwards (+) */
  flex?: number
  abd?: number
  rot?: number
  elbow?: number
  /** forearm turn, palm back (+) */
  pronation?: number
  /** wrist bend towards the palm (+) and towards the thumb (+) */
  wrist?: number
  deviation?: number
  /** 0 relaxed hand, 1 closed fist */
  fist?: number
  /** how much more than the fist says one digit is closed */
  thumb?: number
  /** 0 to 1: the thumb out from the palm, as when a hand spans something */
  stretch?: number
  index?: number
  middle?: number
  ring?: number
  pinky?: number
  /** shrug, on top of what raising the arm already does */
  shrug?: number
}

export interface Leg {
  flex?: number
  abd?: number
  rot?: number
  knee?: number
  /** toes up (+) */
  dorsi?: number
  inversion?: number
  /** bend of the toes, up (+) */
  toes?: number
}

export interface Angles {
  /** pelvis orientation: forward tilt, left side up, turn to the left */
  pelvis?: { tilt?: number; list?: number; turn?: number }
  spine?: Trunk
  neck?: Trunk
  head?: Trunk
  l?: { arm?: Arm; leg?: Leg }
  r?: { arm?: Arm; leg?: Leg }
}

/** Range of each angle, degrees. Solvers and sliders stay inside. */
export const LIMITS = {
  arm: { flex: [-60, 180], abd: [-20, 180], rot: [-90, 90], elbow: [0, 145], pronation: [-85, 85], wrist: [-70, 80], deviation: [-30, 20], fist: [0, 1], shrug: [-10, 30] },
  leg: { flex: [-20, 130], abd: [-25, 45], rot: [-45, 45], knee: [0, 150], dorsi: [-55, 38], inversion: [-20, 35], toes: [-30, 70] },
  spine: { flex: [-25, 80], side: [-35, 35], twist: [-45, 45] },
  // head on trunk measured whole: 61 forward and back, 40 to a side, 75 round (docs/SOURCES.md); each takes half
  neck: { flex: [-30.5, 30.5], side: [-20, 20], twist: [-37.5, 37.5] },
  head: { flex: [-30.5, 30.5], side: [-20, 20], twist: [-37.5, 37.5] },
} as const

export const trunkRotation = (t: Trunk, share: number) => mul(ry((t.twist ?? 0) * share), rx((t.flex ?? 0) * share), rz(-(t.side ?? 0) * share))

export const localRotations = (_: Measures, a: Angles): Quat[] => learnedRotations(a, trunkRotation)

export type { Side }
