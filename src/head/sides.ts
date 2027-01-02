/** The two halves of a face: what one holds more than the other at rest, and which begins a smile. `SideTrait` in person/traits.ts has the values, plus for the left side. */
import type { Traits } from '../person/traits.ts'
import type { Expression } from './base/face.ts'
import { lerp, smoothstep } from './math.ts'

export type Sides = Traits['sides']
/** Millimetres that one side stands above the middle of both at the most, and millimetres that the muscles lift at full strength. */
const BROW = 0.7 / 7.2, LID = 0.32 / 3.45
/** Muscles that smile. */
const SMILES = /^(lip_corner_puller|cheek_raiser|dimpler|upper_lip_raiser)$/
/** Share of a smile that goes over to the side that leads. */
const LEANS = 0.1

/** What the muscles of a resting face hold on one side more than on the other. */
export function toneOf({ brows, lids }: Sides): Expression {
  return {
    ...(brows && { inner_brow_raiser_l: 0.65 * brows * BROW, inner_brow_raiser_r: -0.65 * brows * BROW, outer_brow_raiser_l: brows * BROW, outer_brow_raiser_r: -brows * BROW }),
    ...(lids && { upper_lid_raiser_l: lids * LID, upper_lid_raiser_r: -lids * LID }),
  }
}

/** Left and right of one muscle for somebody who smiles more on one side: both together stay as strong. */
export function leaning(muscle: string, l: number, r: number, smile: number): [number, number] {
  if (!smile || !SMILES.test(muscle)) return [l, r]
  const mean = (l + r) / 2, half = (l - r) / 2, by = lerp(half, Math.sign(smile) * Math.abs(half), smoothstep(0, 0.25, Math.abs(smile))) + LEANS * mean * smile
  return [mean + by, mean - by]
}

/** An expression over that rest: where muscles of the same part work hard, the little that one side held more is gone. */
export function yielding(moves: Expression, sides: Sides | undefined): Expression {
  if (!sides || (!sides.brows && !sides.lids)) return moves
  let brow = 0, lid = 0
  for (const name in moves) {
    const v = Math.abs(moves[name])
    if (name.includes('brow')) brow = Math.max(brow, v)
    else if (name.includes('lid') || name.startsWith('cheek_raiser')) lid = Math.max(lid, v)
  }
  const gone = { brow: smoothstep(0.2, 0.7, brow), lid: smoothstep(0.2, 0.7, lid) }
  if (!gone.brow && !gone.lid) return moves
  const out = { ...moves }
  for (const [name, v] of Object.entries(toneOf(sides))) { const much = name.includes('brow') ? gone.brow : gone.lid; if (much) out[name] = (out[name] ?? 0) - much * v }
  return out
}
