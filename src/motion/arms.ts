/** The named rests of an arm. The angles are our own choice, looked at and not measured. */
import { mix } from '../person/person.ts'
import type { ArmRest } from './ask.ts'

const deg = Math.PI / 180

export interface RestAngles { flex: number; abd: number; rot: number; elbow: number; pronation: number; wrist: number; deviation: number; fist: number }

/** `clear` is how far an arm hangs from the body so that it clears the hips. */
export function restAngles({ kind, loose, hand }: ArmRest, clear: number): RestAngles {
  const arm = armAngles(kind, loose, clear)
  return hand ? { ...arm, pronation: arm.pronation + hand.turn, wrist: arm.wrist + hand.wrist, deviation: hand.deviation, fist: hand.curl } : arm
}

function armAngles(kind: ArmRest['kind'], loose: number, clear: number): RestAngles {
  if (kind === 'front') return { flex: mix(3, 6, loose) * deg, abd: clear, rot: 48 * deg, elbow: mix(20, 26, loose) * deg, pronation: 35 * deg, wrist: 8 * deg, deviation: 0, fist: 0.35 }
  return {
    flex: mix(-3, 3, loose) * deg,
    abd: clear * 0.7,
    rot: mix(20, 8, loose) * deg,
    elbow: mix(9, 20, loose) * deg,
    pronation: mix(30, 10, loose) * deg,
    wrist: mix(3, 8, loose) * deg,
    deviation: 0,
    fist: mix(0.4, 0.28, loose),
  }
}
