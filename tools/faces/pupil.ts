/** The eyes and the mouth of a face as our page adds it up: how much of each pupil a camera in front of it sees, and where the corners of the lips go. */
import { LID_REACH, LIDS, poser, type Expression, type Lid } from '../../src/head/base/face.ts'
import { muscles } from '../../src/head/base/muscles.ts'
import { around, awake, facing, pupil } from '../../src/head/base/pupils.ts'
import { expressionOf, lidFall, MOODS, type Mood, type MoodName } from '../../src/head/moods.ts'
import type { Person } from '../../src/person/person.ts'
import { lidMoves, shapeWhole, type Whole, type WornMouth } from '../../src/person/whole.ts'
import { faced } from '../../src/render/faced.ts'
import { lidded } from '../../src/render/lidded.ts'
import { base, data, plan } from '../levels/people.ts'

const table = muscles(base, plan), names = Object.keys(LIDS) as Lid[]
/** The same people as in the count of the mouths (mouths.ts), 48 women and 48 men: nobody chose them. */
export const PEOPLE = Array.from({ length: 96 }, (_, n) => ({ seed: ((n >> 1) + 1) * 37, sex: n & 1, age: [22, 35, 48, 60, 70, 82][(n >> 1) % 6] }))

export function faceOf(person: Person) {
  const whole = shapeWhole(data, base, plan, person), { skin: { position, normal } } = lidMoves(base, plan, person, whole as Whole), { worn: { positions }, head: { eyes, lashes }, size } = whole, mm = size / 1000
  const lids = lidded(names.map((lid) => ({ position: position[lid], normal: normal[lid] }))), { brows, lids: falls } = awake(base, poser(base, person)), face = faced(table, { lining: { at: [], by: new Float32Array(0) }, brows, lids: falls } as unknown as WornMouth, plan.indices, positions, size)
  const open = (Math.max(...lashes[0].map((p) => p[1])) - eyes[0][1]) / mm, near = around(positions, plan.indices, eyes, mm)
  /** as `lidsAt` of figure.ts does it */
  const skin = (moves: Expression, told: Mood = {}) => {
    const { eye: { yaw, pitch } } = facing(told), shut = lidFall(told.lids ?? 0, open, falls), way = 1 - shut, reach = (angle: number, to: keyof typeof LID_REACH) => Math.min(1.2, Math.max(0, angle / LID_REACH[to])) * way
    const weights: Record<Lid, number> = { shut, half: 4 * shut * way, up: reach(pitch, 'up'), down: reach(-pitch, 'down'), left: reach(yaw, 'left'), right: reach(-yaw, 'right') }, at = positions.slice(), by = lids.mix(names.map((lid) => weights[lid]))
    const more = face.mix(table.names.map((name) => (moves[name] ?? 0) * (name.startsWith('upper_lid_raiser') ? way : 1)), shut, { points: lids.points, by })
    for (const [points, add] of [[lids.points, by], [face.points, more]] as const) points.forEach((v, i) => { for (let k = 0; k < 3; k++) at[v * 3 + k] += add[i * 6 + k] })
    return at
  }
  const told = (name: MoodName | null, amount: number): [Expression, Mood] => { const { lids, head, gaze }: Mood = name ? MOODS[name] : {}; return [name ? expressionOf(name, amount) : {}, { lids: (lids ?? 0) * amount, head, gaze }] }
  return {
    whole, brows, lids: falls,
    /** the share of each pupil that is in sight, left first */
    pupils(name: MoodName | null, amount = 1): [number, number] { const [moves, mood] = told(name, amount), at = skin(moves, mood), way = facing(mood); return eyes.map((eye, i) => pupil(at, near[i], eye, way, mm)) as [number, number] },
    /** how high the corners of the mouth lie over the middle of the lips, millimetres, left first */
    corners(name: MoodName | null, amount = 1): [number, number] { const at = skin(...told(name, amount)), { rim } = table, y = (pair: number) => (at[rim[pair * 2] * 3 + 1] + at[rim[pair * 2 + 1] * 3 + 1]) / 2 / mm, last = rim.length / 2 - 1, middle = y(last >> 1); return [y(last) - middle, y(0) - middle] },
  }
}
