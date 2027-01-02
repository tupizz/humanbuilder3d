/** Eight expressions as amounts of the moves the learned head knows, over the way each face rests. Left and right are the person's own. */
import type { Expression } from './base/face.ts'
import { smoothstep } from './math.ts'
import { leaning, type Sides as Own } from './sides.ts'

/** One side of a face more than the other: [left, right]. A single number is both alike. */
type Sides = number | [left: number, right: number]
export interface Mood {
  sides?: Record<string, Sides>
  /** moves without a side */
  whole?: Expression
  /** how far the upper lids come down: at 1 they reach the middle of the pupil, however wide this person's eyes are */
  lids?: number
  /** how much of the pupil it shows at rest an eye still shows when brow or lid come down: where the lids are heavy these go only so far (base/pupils.ts) */
  keeps?: number
  /** where the eyes go while nobody has them look at something, and how the head is held; degrees */
  gaze?: { yaw: number; pitch: number }
  head?: { yaw: number; pitch: number; roll: number }
  /** how deep the skin folds: across the forehead, between the brows, beside the eyes and from the nose to the mouth, 0 to 1 */
  lines?: { forehead?: number; frown?: number; eyes?: number; cheeks?: number }
}

/** the lids of who is tired, which come down farther than in any other expression */
const DEEP = 0.72
export const MOODS = {
  // at ease and well: the rest of this person, with a little life around eyes and mouth
  calm: { sides: { lip_corner_puller: [0.15, 0.12], cheek_raiser: 0.16, lid_tightener: 0.05 } },
  // eye and cheek come with the mouth, or it is a mask
  smile: { sides: { lip_corner_puller: [0.6, 0.47], cheek_raiser: [0.54, 0.45], lid_tightener: [0.16, 0.12], dimpler: [0.08, 0] }, head: { yaw: 0, pitch: 0, roll: 1.5 }, lines: { eyes: 0.4, cheeks: 0.4 } },
  grin: { sides: { lip_corner_puller: [0.72, 0.64], cheek_raiser: [0.66, 0.6], lid_tightener: 0.16, upper_lip_raiser: 0.2, lower_lip_depressor: [0.2, 0.17], outer_brow_raiser: 0.08 }, whole: { jaw_drop: 0.2 }, head: { yaw: 0, pitch: 1, roll: 2 }, lines: { eyes: 0.75, cheeks: 0.8 } },
  // a real laugh narrows the eye from below, a lid that falls from above is tiredness
  laugh: { sides: { lip_corner_puller: [0.8, 0.73], cheek_raiser: [1, 0.94], lid_tightener: 0.42, upper_lip_raiser: [0.26, 0.22], lower_lip_depressor: [0.58, 0.54], outer_brow_raiser: 0.14 }, whole: { jaw_drop: 0.55 }, lids: 0.23, head: { yaw: 0, pitch: 5, roll: -2.5 }, lines: { forehead: 0.1, eyes: 1, cheeks: 1 } },
  attention: { sides: { inner_brow_raiser: [0.8, 0.74], outer_brow_raiser: [0.95, 0.78], upper_lid_raiser: 0.3, lower_lip_depressor: 0.12 }, whole: { jaw_drop: 0.16 }, head: { yaw: 0, pitch: -3, roll: 3.5 }, lines: { forehead: 0.7 } },
  // the mouth is drawn aside and pressed, with both corners down: one that goes up is a smile
  doubt: { sides: { inner_brow_raiser: [0.5, 0], outer_brow_raiser: [1, 0], brow_lowerer: [0, 0.75], lid_tightener: [0.05, 0.4], upper_lid_raiser: [0.12, 0], lip_corner_depressor: [0.45, 0.6], lip_pressor: [0.2, 0.3] }, whole: { mouth_right: 0.15, chin_raiser_b: 0.35 }, keeps: 0.66, gaze: { yaw: 9, pitch: 1 }, head: { yaw: -4, pitch: -1, roll: -5 }, lines: { forehead: 0.55, frown: 0.4 } },
  worry: { sides: { inner_brow_raiser: [1.2, 1.08], brow_lowerer: [0.7, 0.8], lip_corner_depressor: [0.38, 0.5], lip_stretcher: [0.32, 0.46], lip_pressor: 0.3, upper_lid_raiser: 0.3 }, whole: { chin_raiser_b: 0.2 }, keeps: 0.83, head: { yaw: 0, pitch: -2, roll: 3 }, lines: { forehead: 0.7, frown: 0.9 } },
  // the lid rests on the pupil and the eye looks low, or it is sleep or a white under the iris
  tired: { sides: { inner_brow_raiser: [0.3, 0.22], lip_corner_depressor: [0.42, 0.52] }, lids: DEEP, keeps: 0.25, gaze: { yaw: -2, pitch: -10 }, head: { yaw: 0, pitch: -4, roll: -5 } },
} satisfies Record<string, Mood>
export type MoodName = keyof typeof MOODS

/** Every move that some expression uses. */
export const MUSCLES = [...new Set(Object.values(MOODS).flatMap(({ sides = {}, whole = {} }: Mood) => [...Object.keys(sides).flatMap((name) => [`${name}_l`, `${name}_r`]), ...Object.keys(whole)]))].sort()

/** One expression by `amount`, as moves of the learned head; `own` says which side of this person smiles more. */
export function expressionOf(name: MoodName, amount = 1, own?: Own): Expression {
  const { sides = {}, whole = {} }: Mood = MOODS[name], out: Expression = {}
  for (const [k, v] of Object.entries(sides)) { const [l, r] = leaning(k, ...(typeof v === 'number' ? [v, v] as const : v), own?.smile ?? 0); if (l) out[`${k}_l`] = l * amount; if (r) out[`${k}_r`] = r * amount }
  for (const [k, v] of Object.entries(whole)) out[k] = v * amount
  // a jaw that opens a little under a hardly begun smile would show a slit: it comes later than the corners
  if (out.jaw_drop) for (const k of ['jaw_drop', 'lower_lip_depressor_l', 'lower_lip_depressor_r']) if (out[k]) out[k] *= smoothstep(0.1, 0.75, amount)
  return out
}

/** Millimetres an upper lid has to go until the eye is shut. */
export const LID_WAY = 9.5
/** `lids` of an expression as a share of the way to a shut eye, for somebody whose lid stands `open` millimetres over the middle of the pupil. `goes` is how much of the deepest fall their lids take part in: less than all of it slows the lid down more the lower it is, so that it never stops short. */
export const lidFall = (lids: number, open: number, goes = 1) => (lids && goes ? (lids * goes * open) / (goes + ((1 - goes) * lids) / DEEP) / LID_WAY : 0)
