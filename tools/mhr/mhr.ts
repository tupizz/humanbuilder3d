/**
 * The forward pass of MHR written again for JavaScript. Centimetres inside, metres outside.
 * Based on MHR, Copyright (c) Meta Platforms, Inc. and affiliates, Apache 2.0 (docs/licences/mhr.txt).
 */
import { dot, fromEuler, fromQuat, mulM, mulV, skin, type M3, type V3 } from './algebra.ts'
import { readFlat } from './flat.ts'

export type Mhr = ReturnType<typeof loadMhr>
export interface MhrState { rotation: M3[]; position: V3[]; scale: number[]; joint: Float64Array }

export function loadMhr(lod: number) {
  const rig = readFlat('mhr-rig'), mesh = readFlat(`mhr-lod${lod}`)
  const transform = rig.floats('transform')
  const rows: number[] = [], columns: number[] = [], values: number[] = []
  transform.forEach((v, i) => v && (rows.push((i / 204) | 0), columns.push(i % 204), values.push(v)))
  const pre = rig.floats('prerotations'), bind = rig.floats('inverseBind')
  const joints = rig.names('joints')
  const limits = Array.from({ length: 204 }, (): [number, number] => [-Infinity, Infinity])
  const [index, min, max] = [rig.ints('limitIndex'), rig.floats('limitMin'), rig.floats('limitMax')]
  index.forEach((p, i) => (limits[p] = [min[i], max[i]]))
  return {
    joints, parameters: rig.names('parameters'), parents: rig.ints('parents'), offsets: rig.floats('offsets'), limits,
    rows: Int32Array.from(rows), columns: Int32Array.from(columns), values: Float32Array.from(values),
    pre: joints.map((_, j) => fromQuat(pre, j * 4)), bindRotation: joints.map((_, j) => fromQuat(bind, j * 8 + 3)), bind,
    mlpOut: rig.ints('mlpOut'), mlpIn: rig.ints('mlpIn'), mlpWeight: rig.floats('mlpWeight'),
    base: mesh.floats('base'), identity: mesh.floats('identity'), triangles: Uint32Array.from(mesh.ints('triangles')),
    skinIndex: mesh.ints('skinIndex'), skinWeight: mesh.floats('skinWeight'),
    start: mesh.ints('correctiveStart'), vertex: mesh.ints('correctiveVertex'), delta: mesh.floats('correctiveDelta'),
  }
}

/** Where every joint is, for 204 pose and size parameters. */
export function mhrState(m: Mhr, parameters: ArrayLike<number>): MhrState {
  const n = m.joints.length
  const joint = new Float64Array(n * 7)
  for (let i = 0; i < m.values.length; i++) joint[m.rows[i]] += m.values[i] * parameters[m.columns[i]]
  const rotation: M3[] = new Array(n), position: V3[] = new Array(n), scale: number[] = new Array(n)
  for (let j = 0; j < n; j++) {
    const o = j * 7, p = m.parents[j]
    const r = mulM(m.pre[j], fromEuler(joint[o + 3], joint[o + 4], joint[o + 5]))
    const t: V3 = [joint[o] + m.offsets[j * 3], joint[o + 1] + m.offsets[j * 3 + 1], joint[o + 2] + m.offsets[j * 3 + 2]]
    const s = 2 ** joint[o + 6]
    if (p < 0) [rotation[j], position[j], scale[j]] = [r, t, s]
    else {
      const moved = mulV(rotation[p], t)
      rotation[j] = mulM(rotation[p], r)
      position[j] = [position[p][0] + scale[p] * moved[0], position[p][1] + scale[p] * moved[1], position[p][2] + scale[p] * moved[2]]
      scale[j] = scale[p] * s
    }
  }
  return { rotation, position, scale, joint }
}

/** The person before posing: mean plus 45 shapes. */
export function mhrShape(m: Mhr, identity: ArrayLike<number>): Float32Array {
  const out = m.base.slice()
  for (let c = 0; c < identity.length; c++) {
    const w = identity[c]
    if (w) for (let i = 0, o = c * out.length; i < out.length; i++) out[i] += w * m.identity[o + i]
  }
  return out
}

/** How strongly each of the 3000 correctives acts in this pose. */
export function mhrActivation(m: Mhr, joint: Float64Array): Float32Array {
  const feature = new Float32Array(750)
  for (let j = 2; j < m.joints.length; j++) {
    const r = fromEuler(joint[j * 7 + 3], joint[j * 7 + 4], joint[j * 7 + 5])
    feature.set([r[0] - 1, r[3], r[6], r[1], r[4] - 1, r[7]], (j - 2) * 6)
  }
  const out = new Float32Array(3000)
  for (let i = 0; i < m.mlpWeight.length; i++) out[m.mlpOut[i]] += m.mlpWeight[i] * feature[m.mlpIn[i]]
  return out
}

export function mhrCorrect(m: Mhr, activation: Float32Array, shape: Float32Array): void {
  for (let c = 0; c < 3000; c++) {
    const a = activation[c]
    if (a <= 0) continue
    for (let i = m.start[c]; i < m.start[c + 1]; i++) {
      const v = m.vertex[i] * 3
      shape[v] += a * m.delta[i * 3]
      shape[v + 1] += a * m.delta[i * 3 + 1]
      shape[v + 2] += a * m.delta[i * 3 + 2]
    }
  }
}

/** 3x4 matrices, result in metres. */
export function mhrMatrices(m: Mhr, state: MhrState): Float64Array {
  const n = m.joints.length, out = new Float64Array(n * 12)
  for (let j = 0; j < n; j++) {
    const s = state.scale[j], b = m.bind.subarray(j * 8, j * 8 + 3), scale = s * m.bind[j * 8 + 7]
    const r = mulM(state.rotation[j], m.bindRotation[j]), t = state.rotation[j]
    for (let k = 0; k < 3; k++) {
      for (let c = 0; c < 3; c++) out[j * 12 + k * 4 + c] = (r[k * 3 + c] * scale) / 100
      out[j * 12 + k * 4 + 3] = (state.position[j][k] + s * dot(t.slice(k * 3, k * 3 + 3), b)) / 100
    }
  }
  return out
}

export function mhrMesh(m: Mhr, shape: Float32Array, parameters: ArrayLike<number>, correct = true): Float32Array {
  const state = mhrState(m, parameters), rest = shape.slice()
  if (correct) mhrCorrect(m, mhrActivation(m, state.joint), rest)
  return skin(rest, mhrMatrices(m, state), m.skinIndex, m.skinWeight, 4)
}
