/** Run once at the reference revision for out/before, then on the current exporter for out/pr. */
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
import { coincident } from './coincident.ts'
import { createCharacter, readCharacter, writeCharacter } from '../../src/character/character.ts'
import { createRng } from '../../src/person/rng.ts'
import { exportGLB } from '../../src/export/index.ts'
import type { HairOptions } from '../../src/human/fields.ts'

const random = createRng(74, 'export.hair')
const samples = [
  ['short-dark', 31, { beard: 'short', color: 'black', style: 'crewcut', type: 'straight' }],
  ['short-light', 29, { beard: 'short', color: 'blond', style: 'sidepart', type: 'wavy' }],
  ['stubble', 25, { beard: 'stubble', color: 'darkbrown', style: 'coilfade', type: 'coily' }],
  ['full', 36, { beard: 'full', color: 'brown', style: 'brushed', type: 'wavy' }],
  ['gray', 62, { beard: 'short', color: 'gray', style: 'crop', type: 'straight' }],
  ['straight', 24, { beard: 'none', style: 'crop', type: 'straight' }],
  ['wavy', 28, { beard: 'none', style: 'curlytop', type: 'wavy' }],
  ['coily', 21, { beard: 'none', style: 'curlytop', type: 'coily' }],
  ['salt-pepper', 51, { beard: 'short', color: 'darkbrown', style: 'brushed', type: 'wavy' }],
  ['wavy-fringe', 28, { beard: 'none', style: 'curlytop', type: 'wavy' }],
] as const satisfies readonly (readonly [string, number, HairOptions])[]
const validator = createRequire(import.meta.url)('../../out/validator/node_modules/gltf-validator')
const folder = process.argv[2]
if (!['out/before', 'out/pr'].includes(folder)) throw new Error('Choose out/before or out/pr.')
const requested = process.argv.slice(3)
for (const [name, age, hair] of samples) {
  const seed = Math.floor(random.next() * 2 ** 32)
  if (requested.length && !requested.includes(name)) continue
  const stem = folder + '/' + name
  const sheet = folder === 'out/before'
    ? createCharacter({ person: { seed, sex: 'male', age, hair, ...(name === 'short-light' && { skin: { melanin: 0.17 } }) } })
    : readCharacter(readFileSync('out/before/' + name + '.character.json', 'utf8'))
  const { glb, maps, credits } = await exportGLB(sheet, { expressions: true })
  const overlap = folder === 'out/pr' ? coincident(glb) : {}
  if (Object.keys(overlap).length) throw new Error('Coincident faces in ' + name + ' ' + JSON.stringify(overlap))
  const report = await validator.validateBytes(glb)
  if (report.issues.numErrors || report.issues.numWarnings) throw new Error(JSON.stringify(report.issues))
  writeFileSync(stem + '.character.json', writeCharacter(sheet))
  writeFileSync(stem + '.glb', glb)
  for (const [app, map] of Object.entries(maps)) writeFileSync(stem + '.' + app + '.json', JSON.stringify(map, null, 2))
  writeFileSync(stem + '.credits.txt', credits)
  writeFileSync(stem + '.report.json', JSON.stringify(report, null, 2))
  console.log(name, seed, glb.length, 'bytes', sheet.person.hair)
}
