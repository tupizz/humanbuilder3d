/** Makes the data of the learned body from the makers' files: `node tools/mhr/build.ts`. They are not in git, what this writes is. */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { bone, BONES } from '../../src/body/skeleton.ts'
import { MARK, readSkin } from '../../src/body/skin.ts'
import { bake } from './bake.ts'
import { BASES } from './flat.ts'
import { loadMhr } from './mhr.ts'
import { NOTICE, pack, steps } from './pack.ts'
import { boneOf } from './rest.ts'
import { table } from './table.ts'

const MAKERS = {
  model: 'MHR 1.2.2, https://github.com/facebookresearch/MHR, commit 137525d1f27011afe65e475b9b3071518d43f954',
  'rig.npz': '58edb549bda280c0f42a991b5d7f623cf5193c95afc524b252bf0c546de276b7',
  'lod2.npz': '01fb5ce8d5745c15663e39c488fea8217ed3ace63ff9dc8d8e8858d3e54e3ac7',
}
const OUT = 'src/body/data'
const sha = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex')

for (const [name, path] of [['rig.npz', 'mhr/common/rig.npz'], ['lod2.npz', 'mhr/lod2/lod2.npz']] as const) {
  if (sha(readFileSync(join(BASES, path))) !== MAKERS[name]) throw new Error(`${path} is not the file this tool was written for`)
}

const m = loadMhr(2), baked = bake(m), count = baked.average.length / 3
const triangles = Int16Array.from(m.triangles, (v, i) => v - (i > 2 ? m.triangles[i - 3] : 0))
// a shoe bends at the ball only: it neither follows the shin nor creases like the skin of a foot
const bareSkin = new Uint8Array(count)
baked.mark.forEach((k, t) => k !== MARK.shoe && k !== MARK.sole && m.triangles.subarray(t * 3, t * 3 + 3).forEach((v) => (bareSkin[v] = 1)))
const skinIndex = new Uint8Array(count * 4), skinWeight = new Uint16Array(count * 4)
for (let v = 0; v < count; v++) {
  const sum = new Map<number, number>()
  for (let k = v * 4; k < v * 4 + 4; k++) if (m.skinWeight[k] > 0) {
    const name = boneOf(m.joints[m.skinIndex[k]]), b = bone(bareSkin[v] ? name : name.replace(/^calf\w*(?=_[lr]$)/, 'foot'))
    sum.set(b, (sum.get(b) ?? 0) + m.skinWeight[k])
  }
  ;[...sum].sort((a, b) => b[1] - a[1] || a[0] - b[0]).forEach(([b, w], k) => ((skinIndex[v * 4 + k] = b), (skinWeight[v * 4 + k] = Math.round(w * 65535))))
}
const person = pack(MAKERS, {
  triangles, mark: baked.mark, skinIndex, skinWeight,
  average: steps([baked.average], 16), shapes: steps(baked.shapes, 8), sizes: steps(baked.sizes, 16), forms: steps(baked.forms, 16),
})

// ---- folds
const start = [0], kept: number[] = []
for (let c = 0; c + 1 < m.start.length; c++) {
  for (let i = m.start[c]; i < m.start[c + 1]; i++) if (bareSkin[m.vertex[i]]) kept.push(i)
  start.push(kept.length)
}
Object.assign(m, { start: Int32Array.from(start), vertex: Int32Array.from(kept, (i) => m.vertex[i]), delta: Float32Array.from(kept.flatMap((i) => [...m.delta.subarray(i * 3, i * 3 + 3)])) })
const counts = Uint16Array.from({ length: m.start.length - 1 }, (_, c) => m.start[c + 1] - m.start[c]), vertex = new Uint16Array(m.vertex.length), delta = new Int8Array(m.vertex.length * 3), unit = new Float32Array(counts.length)
for (let c = 0; c < counts.length; c++) {
  const order = Array.from({ length: counts[c] }, (_, i) => m.start[c] + i).sort((a, b) => m.vertex[a] - m.vertex[b])
  const turned = order.map((i) => {
    const o = m.vertex[i] * 9, d = m.delta.subarray(i * 3, i * 3 + 3)
    return [0, 3, 6].map((r) => baked.turn[o + r] * d[0] + baked.turn[o + r + 1] * d[1] + baked.turn[o + r + 2] * d[2])
  })
  unit[c] = turned.flat().reduce((a, v) => Math.max(a, Math.abs(v)), 0) / 127
  turned.forEach((d, i) => {
    const at = m.start[c] + i
    vertex[at] = m.vertex[order[i]] - (i ? m.vertex[order[i - 1]] : 0)
    if (unit[c]) for (let k = 0; k < 3; k++) delta[k * vertex.length + at] = Math.round(d[k] / unit[c])
  })
}
const order = Array.from(m.mlpOut.keys()).sort((a, b) => m.mlpOut[a] - m.mlpOut[b] || m.mlpIn[a] - m.mlpIn[b])
const strongest = m.mlpWeight.reduce((a, v) => Math.max(a, Math.abs(v)), 0) / 32767
const folds = pack(MAKERS, {
  counts, vertex, delta, unit,
  out: Uint16Array.from(order, (o, i) => m.mlpOut[o] - (i ? m.mlpOut[order[i - 1]] : 0)), heard: Uint16Array.from(order, (o) => m.mlpIn[o]),
  weight: { data: Int16Array.from(order, (o) => Math.round(m.mlpWeight[o] / strongest)), units: [strongest] },
  parent: Uint8Array.from(m.parents, (p) => Math.max(0, p)), bone: Uint8Array.from(m.joints, (n) => bone(boneOf(n))),
  fixed: Float32Array.from(m.pre.flat()), rest: Float32Array.from(baked.rest.rotation.flat()),
}, m.joints)

// ---- the table is measured on what the file gives back
const skin = await readSkin(person), measured = table(m, baked, skin.columns, skin.indices)
mkdirSync(OUT, { recursive: true })
const files: Record<string, Uint8Array | string> = {
  'person-2.bin': person, 'folds-2.bin': folds,
  '../../person/bodyTable.ts': `/** Written by tools/mhr/build.ts, never by hand. ${NOTICE} */\nexport const BODY_TABLE = ${JSON.stringify(measured.data)} as const\n`,
}
for (const [name, bytes] of Object.entries(files)) writeFileSync(join(OUT, name), bytes)
writeFileSync(join(OUT, 'MANIFEST.json'), `${JSON.stringify({ notice: NOTICE, makers: MAKERS, vertices: count, triangles: m.triangles.length / 3, bones: BONES.length, files: Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, { bytes: Buffer.from(bytes).length, sha256: sha(bytes) }])) }, null, 2)}\n`)
console.log(count, 'vertices', m.triangles.length / 3, 'triangles', measured.report, Object.entries(files).map(([n, b]) => `${n} ${(b.length / 1e6).toFixed(2)} MB`).join(', '))
