/**
 * npm install --prefix out/validator --ignore-scripts --no-audit --no-fund --save-exact gltf-validator@2.0.0-dev.3.10
 * node tools/export/verify.ts [eight character files]
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { coincident } from './coincident.ts'
import { createCharacter, readCharacter, writeCharacter, type Character } from '../../src/character/character.ts'
import { exportGLB, type ExportOptions } from '../../src/export/index.ts'
import { createRng } from '../../src/person/rng.ts'

const validator = createRequire(import.meta.url)('../../out/validator/node_modules/gltf-validator')
const folder = 'out/pr'
mkdirSync(folder, { recursive: true })
const rng = createRng(74, 'export.proof'), seed = () => Math.floor(rng.next() * 2 ** 32)
const varied = () => [
  createCharacter({ person: { seed: seed(), sex: 'female', age: 18, fat: 0.16, height: 1.45, hair: { style: 'long', type: 'straight' } } }),
  createCharacter({ person: { seed: seed(), sex: 'male', age: 90, hair: { length: 'bald', beard: 'full' } } }),
  createCharacter({ person: { seed: seed(), sex: 'female', age: 36, fat: 0.48, hair: { type: 'coily', style: 'afro' } } }),
  createCharacter({ person: { seed: seed(), sex: 'male', age: 27, height: 2.08, fat: 0.08, muscle: 24, hair: { style: 'crewcut' } } }),
  createCharacter({ person: { seed: seed(), sex: 'male', age: 59, fat: 0.42, hair: { beard: 'stubble' } } }),
  createCharacter({ person: { seed: seed(), sex: 'female', age: 73, hair: { style: 'bun' } }, mood: { name: 'smile' } }),
  createCharacter({ person: { seed: seed(), sex: 'female', age: 24, hair: { style: 'boxbraids' } }, move: { name: 'walk', speed: 1.6 } }),
  createCharacter({ person: { seed: seed(), sex: 'male', age: 42, hair: { style: 'curlytop', beard: 'short' } }, mood: { name: 'grin' } }),
]
const files = process.argv.slice(2)
if (files.length && files.length !== 8) throw new Error('Supply all eight cast sheets, or none for the provisional sample.')
const first = files.length ? files.map(path => readCharacter(readFileSync(path, 'utf8'))) : varied()
const random = createRng(74, 'export.unselected')
const next = Array.from({ length: 12 }, () => createCharacter({ person: { seed: Math.floor(random.next() * 2 ** 32) } }))
const results: object[] = []
const source = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const meta = { source, package: process.version, platform: process.platform, arch: process.arch, validator: validator.version(), cast: files.length > 0, files, expected: 'zero errors and only free clips', results }
const model = readCharacter(readFileSync('src/character/samples/character-1.json', 'utf8'))
delete model.mood
async function check(stem: string, sheet: Character, options: ExportOptions, keep: boolean) {
  const path = folder + '/' + stem, json = writeCharacter(sheet)
  writeFileSync(path + '.character.json', json)
  const start = performance.now(), { glb, credits, maps } = await exportGLB(json, options)
  const ms = Math.round(performance.now() - start)
  const overlap = coincident(glb)
  if (Object.keys(overlap).length) throw new Error('Coincident faces in ' + stem + ' ' + JSON.stringify(overlap))
  const report = await validator.validateBytes(glb, { maxIssues: 40 })
  writeFileSync(path + '.report.json', JSON.stringify(report, null, 2))
  const gltf = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + new DataView(glb.buffer).getUint32(12, true))))
  const clips = gltf.animations.map((a: { name: string; extras: { sources: string[]; metres: number } }) => ({ name: a.name, ...a.extras }))
  if (clips.some((clip: { sources: string[] }) => clip.sources.some(f => ['run.json', 'acts.json', 'steps.json'].includes(f)))) throw new Error('Restricted source in ' + stem)
  if (keep) {
    writeFileSync(path + '.glb', glb)
    writeFileSync(path + '.credits.txt', credits)
    for (const [key, map] of Object.entries(maps)) writeFileSync(path + '.' + key + '.json', JSON.stringify(map, null, 2))
  }
  const { numErrors, numWarnings, numInfos } = report.issues
  const row = { stem, seed: sheet.person.seed, options, bytes: glb.length, ms, triangles: report.info.totalTriangleCount, numErrors, numWarnings, numInfos, clips, keep }
  results.push(row)
  console.log(stem, row.bytes, ms + ' ms', row.triangles, 'triangles', numErrors, 'errors', numWarnings, 'warnings', numInfos, 'info')
  writeFileSync(folder + '/validation.json', JSON.stringify(meta, null, 2))
  if (numErrors || numWarnings) process.exitCode = 1
}
for (const [i, sheet] of [...first, ...next].entries()) {
  const stem = (i < 8 ? (files.length ? 'cast' : 'sample') : 'random') + '-' + String(i < 8 ? i + 1 : i - 7).padStart(2, '0')
  await check(stem, sheet, { expressions: true }, i < 8)
}
for (const size of ['close', 'medium', 'far'] as const) for (const expressions of [false, true]) {
  const stem = size === 'close' && !expressions ? 'stand' : size + (expressions ? '-editable' : '-baked')
  await check(stem, model, { size, expressions }, true)
}
await check('armsUp', model, { pose: 'armsUp' }, true)
await check('laugh', { ...model, mood: { name: 'laugh', strength: 1 } }, { expressions: true }, true)
