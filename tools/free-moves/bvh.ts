/** Offline reader of BVH recordings: a skeleton in centimetres and one row of numbers per frame. Nothing in the file is run. */
import { axisAngle, mul, rotate, type Quat } from '../../src/body/quat.ts'
import type { Vec3 } from '../../src/person/vec.ts'

export interface Joint { name: string; parent: number; offset: Vec3; channels: string[] }
export interface Recording { fps: number; joints: Joint[]; rows: number[][] }

const AXES: Record<string, Vec3> = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] }

export function readBvh(text: string): Recording {
  const words = text.split(/\s+/).filter(Boolean), joints: Joint[] = [], open: number[] = []
  let i = 0
  const word = (expected?: string) => {
    const w = words[i++]
    if (w === undefined || (expected && w !== expected)) throw new Error(`Expected ${expected ?? 'more'}, found ${w}`)
    return w
  }
  const number = () => {
    const x = Number(word())
    if (!Number.isFinite(x)) throw new Error('Expected a number, found ' + words[i - 1])
    return x
  }
  word('HIERARCHY')
  while (words[i] !== 'MOTION') {
    const w = word()
    if (w === '}') { if (open.pop() === undefined) throw new Error('Unbalanced braces'); continue }
    // The tip of a limb has a place but no name of its own.
    const name = w === 'End' ? (word('Site'), joints[open.at(-1)!].name + 'Tip') : word()
    if (!['ROOT', 'JOINT', 'End'].includes(w)) throw new Error('Unknown word ' + w)
    word('{'); word('OFFSET')
    const joint: Joint = { name, parent: open.at(-1) ?? -1, offset: [number(), number(), number()], channels: [] }
    if (w !== 'End') {
      word('CHANNELS')
      const count = number()
      joint.channels = Array.from({ length: count }, () => {
        const c = word()
        if (!/^[XYZ](position|rotation)$/.test(c)) throw new Error('Unknown channel ' + c)
        return c
      })
    }
    open.push(joints.push(joint) - 1)
  }
  if (open.length || !joints.length) throw new Error('Unbalanced braces')
  word('MOTION'); word('Frames:')
  const frames = number()
  word('Frame'); word('Time:')
  const fps = 1 / number(), width = joints.reduce((n, j) => n + j.channels.length, 0)
  if (!(frames > 1) || !(fps >= 1 && fps <= 240)) throw new RangeError('Empty or untimed recording')
  const rows = Array.from({ length: frames }, () => Array.from({ length: width }, number))
  if (i !== words.length) throw new Error('More numbers than frames')
  return { fps: Math.round(fps * 100) / 100, joints, rows }
}

/** Place in metres and turn of every joint in the world, by name. */
export function posed({ joints }: Recording, row: number[]): Map<string, { at: Vec3; turn: Quat }> {
  const out: { at: Vec3; turn: Quat }[] = []
  let c = 0
  for (const { parent, offset, channels } of joints) {
    let local: Vec3 = [...offset], turn: Quat = [0, 0, 0, 1]
    for (const channel of channels) {
      const axis = 'XYZ'.indexOf(channel[0]), v = row[c++]
      if (channel.endsWith('position')) local = local.with(axis, v) as Vec3
      else turn = mul(turn, axisAngle(AXES[channel[0]], v * Math.PI / 180))
    }
    const p = out[parent], moved = p ? rotate(p.turn, local) : local
    out.push({ at: moved.map((v, k) => (p?.at[k] ?? 0) + v / 100) as Vec3, turn: p ? mul(p.turn, turn) : turn })
  }
  return new Map(joints.map((j, k) => [j.name, out[k]]))
}
