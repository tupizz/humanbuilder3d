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

/** Millimetres that each of these presses on the skin over the lid, at one standard deviation: both of the brow lower its top, and a flatter forehead takes away what it lies on. Alone, each goes all the way. */
const LOWERS = { brows: 2, browArch: 1.5, forehead: 0.9 } as const
/** Millimetres a brow comes down freely, and how much further at the very most when several pull it: there is no more skin over the lid to give way, and it would hang over the eye in a fold. */
const DOWN = 5.2, FURTHER = 1.5

/** The person as their own head lets the controls go: `inner` are the inner corners of both eyes before any control. What is saved about them stays as it is. */
export function withinReach({ traitEyes }: Tables, person: Person, inner: readonly [V3, V3]): Person {
  const { traits } = person
  if (!traits) return person
  const face = { ...traits.face }, apart = Math.abs(inner[0][0] - inner[1][0]), one = 2 * traitEyes.data[FACE_TRAITS.indexOf('eyeSpacing') * 6]
  face.eyeSpacing = clamp(face.eyeSpacing, Math.min(0, (APART[0] - apart) / one), Math.max(0, (APART[1] - apart) / one))
  const lowers = Object.entries(LOWERS) as [keyof typeof LOWERS, number][], down = lowers.reduce((sum, [name, by]) => sum + by * Math.max(0, -face[name]), 0)
  if (down > DOWN) for (const [name] of lowers) if (face[name] < 0) face[name] *= (DOWN + FURTHER * (1 - Math.exp((DOWN - down) / FURTHER))) / down
  return { ...person, traits: { ...traits, face } }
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
