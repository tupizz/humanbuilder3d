// The 52 names that Apple's ARKit gives to the moves of a face, each as a mix of the expressions of the head model.
// Left and right are the person's own. Weights were set by eye; the eyes themselves turn as eyeballs, so eyeLook moves only the lids.
import type { Expression } from './face.ts'

const sided = (names: Record<string, Expression>): Record<string, Expression> => Object.fromEntries(Object.entries(names).flatMap(([name, mix]) =>
  (['Left', 'Right'] as const).map((side) => [name + side, Object.fromEntries(Object.entries(mix).map(([part, weight]) => [`${part}_${side[0].toLowerCase()}`, weight]))])))

export const ARKIT: Record<string, Expression> = {
  ...sided({
    browDown: { brow_lowerer: 1 }, browOuterUp: { outer_brow_raiser: 1 },
    cheekSquint: { cheek_raiser: 1 },
    eyeBlink: { eyes_closed: 1 }, eyeSquint: { lid_tightener: 1 }, eyeWide: { upper_lid_raiser: 1 },
    eyeLookDown: { eyes_look_down: 1 }, eyeLookUp: { eyes_look_up: 1 },
    mouthSmile: { lip_corner_puller: 0.6, cheek_raiser: 0.35 }, mouthFrown: { lip_corner_depressor: 1 }, mouthDimple: { dimpler: 1 }, mouthStretch: { lip_stretcher: 1 },
    mouthPress: { lip_pressor: 1 }, mouthLowerDown: { lower_lip_depressor: 1 }, mouthUpperUp: { upper_lip_raiser: 1 }, noseSneer: { nose_wrinkler: 1 },
  }),
  // In is towards the nose, so the sides cross.
  eyeLookInLeft: { eyes_look_right_l: 1 }, eyeLookInRight: { eyes_look_left_r: 1 }, eyeLookOutLeft: { eyes_look_left_l: 1 }, eyeLookOutRight: { eyes_look_right_r: 1 },
  browInnerUp: { inner_brow_raiser_l: 1, inner_brow_raiser_r: 1 },
  cheekPuff: { cheek_puff_l: 0.7, cheek_puff_r: 0.7 },
  jawOpen: { jaw_drop: 1 }, jawForward: { jaw_thrust: 1 }, jawLeft: { jaw_sideways_left: 1 }, jawRight: { jaw_sideways_right: 1 },
  mouthClose: { lips_toward: 0.9 }, mouthLeft: { mouth_left: 1 }, mouthRight: { mouth_right: 1 },
  mouthFunnel: { lip_funneler_lb: 1, lip_funneler_lt: 1, lip_funneler_rb: 1, lip_funneler_rt: 1 }, mouthPucker: { lip_pucker_l: 1, lip_pucker_r: 1 },
  mouthRollLower: { lip_suck_lb: 1, lip_suck_rb: 1 }, mouthRollUpper: { lip_suck_lt: 1, lip_suck_rt: 1 },
  mouthShrugLower: { chin_raiser_b: 1 }, mouthShrugUpper: { chin_raiser_t: 0.3 },
  tongueOut: { tongue_out: 1 },
}
