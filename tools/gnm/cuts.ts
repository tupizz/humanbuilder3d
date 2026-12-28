// GNM_DIR=... node tools/gnm/cuts.ts <modes> <bits> : error of a cut against the full model over 40 people, and its size.
import { brotliCompressSync, constants } from 'node:zlib'
import { pack, small } from '../../src/head/base/file.ts'
import { createRng } from '../../src/person/rng.ts'
import { reduce } from './reduce.ts'
import { readModel, readSampler, VERTICES } from './model.ts'

const [modes, bits] = process.argv.slice(2).map(Number)
const model = readModel(), sample = readSampler(), size = VERTICES * 3
// Everything on the head above the shoulders that can be seen.
const skin = model.group('skin_exterior'), seen: number[] = []
skin.forEach((w, i) => w > 0.5 && model.template[i * 3 + 1] > 0.17 && seen.push(i * 3, i * 3 + 1, i * 3 + 2))
const people = Array.from({ length: 40 }, (_, seed) => {
  const random = createRng(seed, 'face.own')
  return { weights: sample({ seed, sex: seed % 2, age: 40, blend: [0.1, 0.1, 1, 0.6] }).slice(0, 170).map((w) => w + 0.45 * random.normal()), off: new Float32Array(seen.length) }
})
for (let k = 0; k < 170; k++) {
  const row = model.identity.subarray(k * size, (k + 1) * size), kept = k < modes ? small([row], bits as 8 | 16, []) : undefined
  const lost = Float32Array.from(seen, (i) => row[i] - (kept ? kept.scale![0] * kept.data[i] : 0))
  for (const { weights, off } of people) for (let i = 0, w = weights[k]; i < off.length; i++) off[i] += w * lost[i]
}
const errors: number[] = []
for (const { off } of people) for (let i = 0; i < off.length; i += 3) errors.push(Math.hypot(off[i], off[i + 1], off[i + 2]) * 1000)
errors.sort((a, b) => a - b)
const bytes = pack(reduce(model, modes, bits as 8 | 16))
const packed = brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 7 } })
console.log(modes, 'modes', bits, 'bits | mean', (errors.reduce((a, b) => a + b) / errors.length).toFixed(3), 'p95', errors[Math.floor(errors.length * 0.95)].toFixed(3), 'max', errors.at(-1)!.toFixed(3), 'mm')
console.log('raw', (bytes.length / 1e6).toFixed(2), 'brotli', (packed.length / 1e6).toFixed(2), 'MB')
