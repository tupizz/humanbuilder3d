/** What the controls of a face do to the learned head: how far each of them takes every point, added to the head that seed, age and weight have made. */
import type { Person } from '../../person/person.ts'
import { FACE_TRAITS, faceTraits } from '../../person/traits.ts'
import { clamp, type V3 } from '../math.ts'
import { toneOf } from '../sides.ts'
import type { Expression } from './face.ts'
import type { Tables } from './file.ts'

/** mm that a lid opens for one standard deviation: the upper one up, the lower one down */
const OPENS = { upper: 0.3, lower: 0.14 }
/** Above the middle of the pupil the upper lid rests no higher and no lower, mm: fright and sleep begin there. */
const RESTS = [2.9, 5.15] as const

/** Metres between the inner corners of the eyes: no control takes them closer together or further apart. Worn, a head is up to a tenth smaller or larger. What the seed draws beyond that stays. */
const APART = [0.0238, 0.0428] as const

/** The person as their own head lets the controls go: `inner` are the inner corners of both eyes before any control. */
export function withinReach({ traitEyes }: Tables, person: Person, inner: readonly [V3, V3]): Person {
  const { traits } = person, asked = traits?.face.eyeSpacing
  if (!traits || !asked) return person
  const apart = Math.abs(inner[0][0] - inner[1][0]), one = 2 * traitEyes.data[FACE_TRAITS.indexOf('eyeSpacing') * 6], eyeSpacing = clamp(asked, Math.min(0, (APART[0] - apart) / one), Math.max(0, (APART[1] - apart) / one))
  return eyeSpacing === asked ? person : { ...person, traits: { ...traits, face: { ...traits.face, eyeSpacing } } }
}

/** Moves every point of the head, in the order of the tables, and the middle of both eyeballs. Says whether there was anything to move. */
export function addTraits({ traitStart, traitAt, traitBy, traitEyes }: Tables, person: Person, all: Float32Array, eyes?: Float32Array): boolean {
  const face = faceTraits(person)
  if (!face) return false
  FACE_TRAITS.forEach((name, row) => {
    const much = face[name], unit = much * traitBy.scale![row]
    if (!much) return
    for (let i = traitStart.data[row]; i < traitStart.data[row + 1]; i++) for (let k = 0, at = traitAt.data[i] * 3; k < 3; k++) all[at + k] += unit * traitBy.data[i * 3 + k]
    if (eyes) for (let k = 0; k < 6; k++) eyes[k] += much * traitEyes.data[row * 6 + k]
  })
  return true
}

/** How far the controls take one mark of the face: what hangs on that mark and is not meant to go along takes it off again. */
export function traitOf({ traitStart, traitAt, traitBy, marks, markWeights }: Tables, person: Person, mark: number): V3 {
  const out: V3 = [0, 0, 0], face = faceTraits(person)
  if (face) FACE_TRAITS.forEach((name, row) => {
    if (!face[name]) return
    const at = traitAt.data.subarray(traitStart.data[row], traitStart.data[row + 1])
    for (let j = mark * 3; j < mark * 3 + 3; j++) {
      const i = at.indexOf(marks.data[j])
      if (i >= 0) for (let k = 0; k < 3; k++) out[k] += face[name] * markWeights.data[j] * traitBy.scale![row] * traitBy.data[(traitStart.data[row] + i) * 3 + k]
    }
  })
  return out
}

/** What the muscles of a resting face hold besides: how wide the eyes stand, and what one side does more than the other. `upper` is where the lids of this person rest without, mm over the middle of the pupil. */
export function restOf({ traits }: Person, upper: readonly [left: number, right: number]): Expression {
  if (!traits) return {}
  const { face: { eyes }, sides } = traits, out = toneOf(sides)
  for (const [i, side] of ['l', 'r'].entries()) {
    const name = `upper_lid_raiser_${side}`, lid = clamp(upper[i] + OPENS.upper * eyes + 3.45 * (out[name] ?? 0), ...RESTS) - upper[i]
    if (lid) out[name] = lid / 3.45
    if (eyes) out[`lid_tightener_${side}`] = (-OPENS.lower * eyes) / 3.45
  }
  return out
}
