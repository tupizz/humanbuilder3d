// The full GNM Head v4 (Google, Apache 2.0) as downloaded, and people drawn from it with its own sampler.
// The folder of the download is given by GNM_DIR; nothing of it is kept in the repository.
import { join } from 'node:path'
import { createRng } from '../../src/person/rng.ts'
import { readNpz } from './npz.ts'

const dir = process.env.GNM_DIR ?? ''
export const VERTICES = 17821

export type Who = { seed: number; sex: number; age: number; blend: [middleEastern: number, asian: number, white: number, black: number] }

const floats = (file: Record<string, { data: unknown }>, name: string) => file[name].data as Float32Array

export function readModel() {
  const full = readNpz(join(dir, 'model/gnm_head.npz')), named = readNpz(join(dir, 'model/gnm_openxr_head.npz'))
  const groups = floats(full, 'vertex_groups'), names = full.vertex_group_names.data as string[]
  return {
    template: floats(full, 'template_vertex_positions'), identity: floats(full, 'vertex_identity_basis'),
    expression: floats(named, 'expression_basis'), expressionNames: named.expression_names.data as string[],
    triangles: Uint32Array.from(full.triangles.data as Int32Array), mirror: full.mirror_indices.data as Int32Array,
    joints: floats(full, 'template_joint_positions'), jointIdentity: floats(full, 'joint_identity_basis'),
    group: (name: string) => groups.subarray(names.indexOf(name) * VERTICES, (names.indexOf(name) + 1) * VERTICES), names,
  }
}
export type Model = ReturnType<typeof readModel>

export function readNet() {
  const net = readNpz(join(dir, 'repo/gnm/shape/data/semantic_sampler/identity_decoder_model.npz'))
  return [0, 1, 2, 3, 4].map((i) => ({ kernel: floats(net, `kernel_${i}`), bias: floats(net, `bias_${i}`) }))
}

/** Seeded numbers of one person: 170 for the head, 3 for the eyes, 80 for the teeth. */
export function readSampler() {
  const layers = readNet()
  return ({ seed, sex, blend }: Who): Float32Array => {
    const random = createRng(seed, 'face.identity'), total = blend.reduce((a, b) => a + b)
    let x = Float32Array.from([...Array.from({ length: 64 }, () => random.normal()), 1 - sex, sex, ...blend.map((b) => b / total)])
    layers.forEach(({ kernel, bias }, n) => {
      const next = Float32Array.from(bias), width = bias.length
      for (let i = 0; i < x.length; i++) if (x[i]) for (let j = 0; j < width; j++) next[j] += x[i] * kernel[i * width + j]
      x = n < layers.length - 1 ? next.map((v) => Math.max(0, v)) : next
    })
    return x
  }
}

export function shape(model: Model, identity: ArrayLike<number>, expression: Record<string, number> = {}): Float32Array {
  const out = Float32Array.from(model.template), size = VERTICES * 3
  const add = (basis: Float32Array, row: number, weight: number) => {
    if (weight) for (let i = 0, at = row * size; i < size; i++) out[i] += weight * basis[at + i]
  }
  for (let k = 0; k < identity.length; k++) add(model.identity, k, identity[k])
  for (const [name, weight] of Object.entries(expression)) add(model.expression, model.expressionNames.indexOf(name), weight)
  return out
}

/** Twelve adults of 20 to 70, six of each sex, ancestry blended roughly as in the Brazilian census of 2022. */
export function twelve(round = 1): Who[] {
  const random = createRng(round, 'gnm.twelve')
  return Array.from({ length: 12 }, (_, i) => {
    const draw = random.next(), some = () => 0.15 + random.next()
    // brown: a mix of European, African and Indigenous, for which the Asian group is the nearest there is
    const blend: Who['blend'] = draw < 0.45 ? [0.1 * random.next(), 0.3 * some(), some(), some()] : draw < 0.86 ? [0.35 * random.next(), 0, 1, 0.12 * random.next()] : draw < 0.97 ? [0, 0, 0.12 * random.next(), 1] : [0, 1, 0, 0]
    return { seed: round * 1000 + i, sex: i % 2, age: Math.round(20 + 50 * ((i + random.next()) / 12)), blend }
  })
}
