// GNM_DIR=... node tools/gnm/reduce.ts [modes] [bits] : writes out/base/head.bin, what a phone would load.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { brotliCompressSync } from 'node:zlib'
import { pack, small, type Tables } from '../../src/head/base/file.ts'
import { Region } from '../../src/head/cage.ts'
import { readModel, readNet, readSampler, VERTICES, type Model } from './model.ts'

const TEETH_MODES = 6

/** Vertices along the edge of the lids of the left and right eye, inner corner to outer: upper and lower line each. */
function lidLines(model: Model, corners: [inner: number, outer: number][]): number[][] {
  const socket = model.group('eye_sockets'), skin = model.group('skin'), { template: t, triangles } = model
  const next = new Map<number, Set<number>>()
  const rim = new Set<number>()
  for (let i = 0; i < triangles.length; i += 3) for (let e = 0; e < 3; e++) {
    const a = triangles[i + e], b = triangles[i + ((e + 1) % 3)]
    if (!skin[a] || socket[a] > 0.5 === socket[b] > 0.5) continue
    rim.add(socket[a] > 0.5 ? a : b)
  }
  for (let i = 0; i < triangles.length; i += 3) for (let e = 0; e < 3; e++) {
    const a = triangles[i + e], b = triangles[i + ((e + 1) % 3)]
    if (!rim.has(a) || !rim.has(b)) continue
    for (const [p, q] of [[a, b], [b, a]]) next.set(p, (next.get(p) ?? new Set()).add(q))
  }
  const near = (list: number[], v: number) => list.reduce((best, u) => (Math.hypot(t[u * 3] - t[v * 3], t[u * 3 + 1] - t[v * 3 + 1]) < Math.hypot(t[best * 3] - t[v * 3], t[best * 3 + 1] - t[v * 3 + 1]) ? u : best))
  return corners.flatMap(([inner, outer]) => {
    const side = [...rim].filter((v) => Math.sign(t[v * 3]) === Math.sign(t[inner * 3]))
    const from = near(side, inner), to = near(side, outer)
    // In order round the opening, seen from the front.
    const centre = [0, 1].map((k) => side.reduce((s, v) => s + t[v * 3 + k], 0) / side.length)
    const angle = (v: number) => Math.atan2(t[v * 3 + 1] - centre[1], (t[v * 3] - centre[0]) * Math.sign(t[inner * 3]))
    const round = side.sort((a, b) => angle(a) - angle(b)), a = round.indexOf(to), n = round.length
    const walk = (step: number) => {
      const line = [to]
      for (let i = a + step; line[line.length - 1] !== from; i += step) line.push(round[(i + n * 2) % n])
      return line.reverse()
    }
    return [walk(1), walk(-1)]
  })
}

/** What sets the average man apart from the average woman, along each mode. */
function sexes(): Float32Array {
  const sample = readSampler(), people = 400, out = new Float32Array(170)
  for (let seed = 0; seed < people; seed++) for (const sex of [0, 1]) {
    const identity = sample({ seed, sex, age: 40, blend: [0.1, 0.1, 1, 0.5] })
    for (let k = 0; k < 170; k++) out[k] += ((sex ? 1 : -1) * identity[k]) / people
  }
  return out
}

export function reduce(model: Model, modes: number, bits: 8 | 16): Tables {
  const size = VERTICES * 3, g = model.group
  const row = (basis: Float32Array, k: number) => basis.subarray(k * size, (k + 1) * size)
  const kept = [...Array(modes).keys(), 170, 171, 172, ...Array.from({ length: TEETH_MODES }, (_, i) => 173 + i)]
  // Which surface each vertex belongs to: 0-6 the zones of our own heads, then cornea, inner eye, upper and lower teeth, gums, tongue.
  const zone = new Uint8Array(VERTICES)
  const put = (name: string, value: number) => g(name).forEach((w, i) => w > 0.5 && (zone[i] = value))
  put('skin', Region.nostril)
  put('skin_exterior', Region.skin)
  put('ears', Region.ear)
  put('eye_sockets', Region.lid)
  put('mouth_sock', Region.mouth)
  put('upper_lip', Region.lip)
  put('lower_lip', Region.lip)
  put('eye_interiors', 8)
  put('eye_exteriors', 7)
  put('upper_teeth_and_gums', 9)
  put('lower_teeth_and_gums', 10)
  put('gums', 11)
  put('tongue', 12)
  const marks = readFileSync(join(process.env.GNM_DIR ?? '', 'repo/gnm/shape/data/landmarks/head_sparse_68.txt'), 'utf8').trim().split('\n').map((line) => line.trim().split(/\s+/).map(Number))
  const lines = lidLines(model, [[marks[42][0], marks[45][0]], [marks[39][0], marks[36][0]]])
  const joints = kept.map((k) => Float32Array.from(model.jointIdentity.subarray(k * 12 + 6, k * 12 + 12)))
  return {
    template: small([model.template], 16, [VERTICES, 3]),
    identity: small(kept.map((k) => row(model.identity, k)), bits, [kept.length, VERTICES, 3]),
    kept: { data: Uint8Array.from(kept), shape: [kept.length] },
    expression: small(model.expressionNames.map((_, k) => row(model.expression, k)), 8, [model.expressionNames.length, VERTICES, 3]),
    names: { data: new TextEncoder().encode(model.expressionNames.join(' ')), shape: [model.expressionNames.length] },
    triangles: { data: Uint16Array.from(model.triangles), shape: [model.triangles.length / 3, 3] },
    zone: { data: zone, shape: [VERTICES] },
    marks: { data: Uint16Array.from(marks.flatMap((m) => [m[0], m[2], m[4]])), shape: [68, 3] },
    markWeights: { data: Float32Array.from(marks.flatMap((m) => [m[1], m[3], m[5]])), shape: [68, 3] },
    lines: { data: Uint16Array.from(lines.flat()), shape: lines.map((l) => l.length) },
    eyes: { data: Float32Array.from([...model.joints.subarray(6, 12), ...joints.flatMap((j) => [...j])]), shape: [kept.length + 1, 6] },
    sexes: { data: sexes(), shape: [170] },
    ...Object.fromEntries(readNet().flatMap(({ kernel, bias }, i) => [
      [`kernel${i}`, small([kernel], 16, [kernel.length / bias.length, bias.length])],
      [`bias${i}`, { data: bias, shape: [bias.length] }],
    ])),
  }
}

if (process.argv[1].endsWith('reduce.ts')) {
  const bytes = pack(reduce(readModel(), Number(process.argv[2] ?? 170), process.argv[3] === '16' ? 16 : 8))
  mkdirSync('out/base', { recursive: true })
  writeFileSync('out/base/head.bin', bytes)
  console.log('MB', (bytes.length / 1e6).toFixed(2), 'compressed', process.argv[4] ? (brotliCompressSync(bytes, { params: { 1: 9 } }).length / 1e6).toFixed(2) : '-')
}
