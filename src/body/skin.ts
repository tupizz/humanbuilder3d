/**
 * The skin of a person at rest: an average body and columns added to it, learned from real people.
 * Based on MHR, Copyright (c) Meta Platforms, Inc. and affiliates, Apache 2.0 (docs/licences/mhr.txt).
 */
import type { JoinedPerson } from '../person/join.ts'
import { regionId, vertexNormals } from '../person/part.ts'
import { carry } from '../person/posture.ts'
import { bonePlace, type Solution } from '../person/solve.ts'
import { unpack } from './packed.ts'
import { level, shoe, SHOE, SHOE_VERTICES } from './shoe.ts'
import { bone, BONES } from './skeleton.ts'
import { signedVolume } from './topology.ts'
import { moveWaistband, waistband, type Waistband } from './waistband.ts'

/** What each triangle is. */
export const MARK = { body: 0, hidden: 1, head: 2, shirt: 3, shorts: 4, shoe: 5, palm: 6, sole: 7, nail: 8 } as const

export interface SkinData {
  count: number
  indices: Uint32Array
  mark: Uint8Array
  skinIndex: Uint16Array
  skinWeight: Float32Array
  /** how much of each vertex hangs on the trunk, and the triangles that go with it */
  trunk: { share: Float32Array; indices: Uint32Array }
  /** the average body, then what one unit of each number of a person adds */
  columns: Float32Array[]
  /** for each column the stretches of numbers that are not zero, as first and end */
  touches: Uint32Array[]
  /** the net as it is worn: the same triangles with the feet hidden, then two shoes, left and right */
  worn: { indices: Uint32Array; mark: Uint8Array; skinIndex: Uint16Array; region: Uint8Array }
  feet: { foot: number[]; hem: number[] }[]
  /** the line between shirt and shorts of a straight body, and of a bent one, whose skin has further to go */
  band: Waistband
  bentBand: Waistband
}

const TRUNK = BONES.map((name) => /pelvis|spine/.test(name))

export async function readSkin(bytes: Uint8Array): Promise<SkinData> {
  const file = await unpack(bytes)
  const steps = file.array('triangles') as Int16Array, indices = new Uint32Array(steps.length)
  for (let i = 0; i < steps.length; i++) indices[i] = (steps[i] + (i > 2 ? indices[i - 3] : 0)) & 0xffff
  const weights = file.array('skinWeight') as Uint16Array, count = weights.length / 4, skinWeight = new Float32Array(weights.length)
  for (let v = 0; v < count; v++) {
    const sum = weights[v * 4] + weights[v * 4 + 1] + weights[v * 4 + 2] + weights[v * 4 + 3]
    for (let k = v * 4; k < v * 4 + 4; k++) skinWeight[k] = weights[k] / sum
  }
  const mark = Uint8Array.from(file.array('mark'))
  const columns = [...file.rows('average', count), ...file.rows('shapes', count), ...file.rows('sizes', count), ...file.rows('forms', count)]
  const skinIndex = Uint16Array.from(file.array('skinIndex'))
  const share = new Float32Array(count)
  for (let k = 0; k < count * 4; k++) if (TRUNK[skinIndex[k]]) share[k >> 2] += skinWeight[k]
  const trunk = { share, indices: indices.filter((_, i) => { const t = i - (i % 3); return share[indices[t]] || share[indices[t + 1]] || share[indices[t + 2]] }) }
  const arm = BONES.map((name) => /upperarm|lowerarm|hand|thumb|index|middle|ring|pinky/.test(name))
  const [band, bentBand] = [0.05, 0.1].map((reach) => waistband(indices, columns[0], (v) => !arm[skinIndex[v * 4]], (t) => mark[t] === MARK.shirt, (t) => mark[t] === MARK.shorts, reach))
  return { count, indices, mark, skinIndex, skinWeight, trunk, columns, touches: columns.map(stretches), band, bentBand, ...dress(count, indices, mark, skinIndex, columns[0]) }
}

/** Zeros between two stretches are cheaper to add than to go round when there are few. */
const FEW = 24
function stretches(column: Float32Array): Uint32Array {
  const list: number[] = []
  for (let i = 0; i < column.length; i++) if (column[i]) {
    if (list.length && i - list[list.length - 1] < FEW) list[list.length - 1] = i + 1
    else list.push(i, i + 1)
  }
  return Uint32Array.from(list)
}

function dress(count: number, indices: Uint32Array, mark: Uint8Array, skinIndex: Uint16Array, average: Float32Array): Pick<SkinData, 'worn' | 'feet'> {
  const covered = new Uint8Array(count), leg = new Uint8Array(count), hides = (t: number) => mark[t] === MARK.shoe || mark[t] === MARK.sole
  indices.forEach((v, i) => ((hides((i / 3) | 0) ? covered : leg)[v] = 1))
  const all = Array.from({ length: count }, (_, v) => v).filter((v) => covered[v]), sides = [1, -1].map((side) => all.filter((v) => average[v * 3] * side > 0))
  // a band of the foot stays under the collar, so nothing is open when the heel leans out of it
  const at = (v: number): [number, number, number] => [average[v * 3], average[v * 3 + 1], average[v * 3 + 2]], cut = level(all.filter((v) => leg[v]).map(at))
  const gone = (t: number) => hides(t) && indices.subarray(t * 3, t * 3 + 3).some((v) => at(v)[1] < cut(at(v)[2]) - 0.012)
  // the shoe of the right foot is the left one seen in a mirror
  const shoes = sides.flatMap((_, f) => SHOE.indices.map((_, i) => count + f * SHOE_VERTICES + SHOE.indices[f ? i - (i % 3) + 2 - (i % 3) : i]))
  const bones = ['l', 'r'].flatMap((side) => Array.from({ length: SHOE_VERTICES }, () => [bone(`foot_${side}`), bone(`ball_${side}`), 0, 0]).flat())
  const net = Uint32Array.from([...indices, ...shoes]), marks = Uint8Array.from([...Array.from(mark, (k, t) => (gone(t) ? MARK.hidden : hides(t) ? MARK.body : k)), ...sides.flatMap(() => SHOE.sole.map((s) => (s ? MARK.sole : MARK.shoe)))])
  const region = new Uint8Array(count + sides.length * SHOE_VERTICES), garment = regionId('garment')
  marks.forEach((k, t) => {
    if (k === MARK.shirt || k === MARK.shorts || k === MARK.shoe || k === MARK.sole) for (let i = t * 3; i < t * 3 + 3; i++) region[net[i]] = garment
    if (k === MARK.nail) for (let i = t * 3; i < t * 3 + 3; i++) region[net[i]] = regionId('nail')
    if (k === MARK.palm) for (let i = t * 3; i < t * 3 + 3; i++) region[net[i]] ||= regionId('palm')
  })
  return {
    worn: { indices: net, mark: marks, skinIndex: Uint16Array.from([...skinIndex, ...bones]), region },
    feet: sides.map((foot) => ({ foot, hem: foot.filter((v) => leg[v]) })),
  }
}

/** The bare body in the units of the model, before it is scaled to the person. */
export function bare(data: SkinData, numbers: ArrayLike<number>, out = new Float32Array(data.count * 3)): Float32Array {
  out.set(data.columns[0])
  for (let c = 1; c < data.columns.length; c++) {
    const w = numbers[c], column = data.columns[c], touches = data.touches[c]
    if (w) for (let t = 0; t < touches.length; t += 2) for (let i = touches[t], end = touches[t + 1]; i < end; i++) out[i] += w * column[i]
  }
  return out
}

/** The bend and the waistband change the volume, by a hundredth at most: brings it back evenly over the skin of the trunk. */
export function refill({ indices, trunk, count }: SkinData, positions: Float32Array, volume: number): void {
  const normals = vertexNormals(positions, trunk.indices), missing = volume - signedVolume(positions, indices), before = signedVolume(positions, trunk.indices)
  const out = (much: number) => {
    for (let v = 0, i = 0; v < count; v++) {
      const by = much * trunk.share[v]
      for (let k = 0; k < 3; k++, i++) positions[i] += by * normals[i]
    }
  }
  // how much a millimetre holds
  out(0.001)
  out(0.001 * (missing / (signedVolume(positions, trunk.indices) - before) - 1))
}

/** The dressed person at rest: metres, soles on the floor, ankles over the origin. */
export function learnedSkin(data: SkinData, person: Solution): JoinedPerson {
  const total = data.count + 2 * SHOE_VERTICES, positions = new Float32Array(total * 3), skinWeight = new Float32Array(total * 4)
  bare(data, person.numbers, positions.subarray(0, data.count * 3))
  skinWeight.set(data.skinWeight)
  const body = positions.subarray(0, data.count * 3), volume = person.bend && signedVolume(body, data.indices) * person.scale ** 3
  if (person.bend) carry(person.bend, positions, data.skinIndex, data.skinWeight, data.count)
  let low = Infinity
  for (let i = 1; i < data.count * 3; i += 3) low = Math.min(low, positions[i])
  for (let i = 0; i < data.count * 3; i += 3) {
    positions[i] *= person.scale
    positions[i + 1] = (positions[i + 1] - low) * person.scale
    positions[i + 2] = (positions[i + 2] - person.ankle) * person.scale
  }
  moveWaistband(person.bend ? data.bentBand : data.band, data.indices, positions, person.waistband, -person.ankle * person.scale)
  if (volume) refill(data, body, volume)
  const ball = (bonePlace(bone('ball_l'), person.numbers)[2] - person.ankle) * person.scale, at = (v: number): [number, number, number] => [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]]
  data.feet.forEach(({ foot, hem }, f) => {
    // both are made as a left shoe
    const side = f ? -1 : 1, left = (v: number): [number, number, number] => [at(v)[0] * side, at(v)[1], at(v)[2]]
    const made = shoe(foot.map(left), hem.map(left), ball, person.scale), first = data.count + f * SHOE_VERTICES
    for (let v = 0; v < SHOE_VERTICES; v++) {
      positions.set([made.positions[v * 3] * side, made.positions[v * 3 + 1], made.positions[v * 3 + 2]], (first + v) * 3)
      skinWeight.set([1 - made.toe[v], made.toe[v]], (first + v) * 4)
    }
  })
  const { indices, skinIndex } = data.worn, uvs = new Float32Array(total * 2)
  for (let v = 0; v < total; v++) {
    uvs[v * 2] = 0.5 + Math.atan2(positions[v * 3], positions[v * 3 + 2]) / (2 * Math.PI)
    uvs[v * 2 + 1] = positions[v * 3 + 1] / person.height
  }
  return { positions, indices, normals: vertexNormals(positions, indices), uvs, skinIndex, skinWeight, region: data.worn.region.slice(), morphs: {}, headVertex: new Uint32Array(0) }
}
