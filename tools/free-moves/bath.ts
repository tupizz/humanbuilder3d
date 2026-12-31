/** Offline reader of the pointing trials of Bath: places and axes of the body, in metres, with left +X, up +Y and the panel ahead at +Z. */
import type { Vec3 } from '../../src/person/vec.ts'

export type Axes = { right: Vec3; ahead: Vec3; up: Vec3 }
export interface Body { at: Vec3; axes: Axes }
/** One entry of the index that comes with the trials. The names of its keys are theirs. */
export interface Listed {
  file: string; person: string; frames: number
  box: { Row: number; Column: number; X: number; Y: number; Z: number }
  led: { X: number; Y: number; Z: number }
  gesture: { 'Pointing Hand': 'LEFT' | 'RIGHT' } & Record<'Pointing Start Phase' | 'Pointing Hold Phase' | 'Pointing End Phase', [number, number]>
}
export interface Trial {
  hand: 'l' | 'r'; column: number; row: number; target: Vec3
  /** seconds, from the notes of the authors */
  up: [number, number]; hold: [number, number]; down: [number, number]
  frames: { eye?: Vec3; bodies: Record<(typeof BODIES)[number], Body>; markers: Record<string, Vec3 | undefined> }[]
}
export const RATE = 100
export const BODIES = ['pelvis', 'torso', 'head', 'l_uarm', 'l_larm', 'l_hand', 'r_uarm', 'r_larm', 'r_hand', 'l_foot', 'r_foot'] as const
const turned = ([x, y, z]: number[], unit = 1): Vec3 => [y * unit, z * unit, x * unit]

export function readTrial(text: string, listed: Listed): Trial {
  const [head, ...lines] = text.trim().split(/\r?\n/).map(line => line.split(','))
  const column = new Map(head.map((name, i) => [name.trim(), i]))
  const of = (name: string) => {
    const i = column.get(name)
    if (i === undefined) throw new Error('No column ' + name)
    return i
  }
  // A lost marker is an empty cell. Zero for all three is the origin of the room, where nobody stands.
  const place = (columns: number[]) => {
    const read = (row: string[]) => columns.map(i => row[i] === '' || row[i] === undefined ? NaN : Number(row[i]))
    return (row: string[]) => {
      const v = read(row)
      return v.every(Number.isFinite) && v.some(x => x !== 0) ? turned(v, 0.001) : undefined
    }
  }
  const bodies = BODIES.map(name => {
    const at = place(['X', 'Y', 'Z'].map(k => of(`${name} ${k}`))), first = of(name + ' 0')
    return (row: string[]) => {
      const where = at(row), m = row.slice(first, first + 11).map(Number)
      if (!where || !m.every(Number.isFinite)) throw new Error(`${listed.file}: no ${name}`)
      return [name, { at: where, axes: { right: turned(m.slice(0, 3)), ahead: turned(m.slice(4, 7)), up: turned(m.slice(8, 11)) } }] as const
    }
  })
  const fingers = [...column.keys()].flatMap(name => {
    const found = /^([LR]H)_[LR](\w+) X$/.exec(name)
    if (!found) return []
    const stem = name.slice(0, -2), key = found[1][0].toLowerCase() + found[2]
    return [[key, place(['X', 'Y', 'Z'].map(k => of(`${stem} ${k}`)))] as const]
  })
  // Three people have no eyes in the recording. Their glasses did not track.
  const eye = column.has('CYCLOPS_X') ? place(['CYCLOPS_X', 'CYCLOPS_Y', 'CYCLOPS_Z'].map(of)) : () => undefined
  if (lines.length !== listed.frames) throw new Error(`${listed.file}: ${lines.length} frames, expected ${listed.frames}`)
  const phase = (name: 'Pointing Start Phase' | 'Pointing Hold Phase' | 'Pointing End Phase') => {
    const [a, b] = listed.gesture[name]
    if (!(a >= 0 && b > a)) throw new Error(`${listed.file}: ${name} runs from ${a} to ${b}`)
    return [a / RATE, b / RATE] as [number, number]
  }
  return {
    hand: listed.gesture['Pointing Hand'] === 'LEFT' ? 'l' : 'r', column: listed.box.Column, row: listed.box.Row,
    target: turned([listed.led.X, listed.led.Y, listed.led.Z], 0.001),
    up: phase('Pointing Start Phase'), hold: phase('Pointing Hold Phase'), down: phase('Pointing End Phase'),
    frames: lines.map(row => ({ eye: eye(row), bodies: Object.fromEntries(bodies.map(b => b(row))) as Trial['frames'][number]['bodies'], markers: Object.fromEntries(fingers.map(([k, f]) => [k, f(row)])) })),
  }
}
