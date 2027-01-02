/** Build the inputs for compare.ts --page and walk.ts --page. Run from
 * the root with the validator installed as described in verify.ts.
 * Use --still with a named outfit for its separate, walk-free comparison. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { writeCharacter } from '../../src/character/character.ts'
import { exportGLB } from '../../src/export/index.ts'
import { outfits, sample } from '../clothes/cases.ts'
import { coincident } from './coincident.ts'

const validator = createRequire(import.meta.url)('../../out/validator/node_modules/gltf-validator')
const source = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const sizes = ['close', 'medium', 'far'] as const
const folder = 'out/pr/wardrobe'
mkdirSync(folder, { recursive: true })
const sets = { summer: 16, winter: 20, knit: 34, hiking: 17 }
const pieces = { plain: 0, tee: 0, trousers: 0, leather: 0, long: 18, shorts: 9, ankle: 3, knee: 6, low: 12, high: 15, sneakers: 1, boots: 2 }
const cases = { ...sets, ...pieces }
const still = process.argv.includes('--still')
const names = process.argv.slice(3).filter(n => n !== '--still')
const body = Number(process.argv[2])
if (!Number.isInteger(body)) throw new Error('Pass a body from tools/clothes/cases.ts and optional outfit names or --all.')
for (const name of names.includes('--all') ? Object.keys(outfits) : names.length ? names : Object.keys(cases)) {
  const index = Object.hasOwn(cases, name) ? cases[name as keyof typeof cases] : Number(name)
  const full = Object.hasOwn(sets, name), single = Object.hasOwn(pieces, name)
  const sheet = sample(body, index, !single)
  if (name === 'tee') sheet.clothes.top.pattern = 'stripes'
  if (name === 'trousers') sheet.clothes.bottom.pattern = 'plaid'
  if (name === 'leather' || name === 'knit') sheet.clothes.shoes.pattern = 'plaid'
  if (name === 'hiking') sheet.clothes.shoes.pattern = 'blocks'
  const stem = folder + '/' + body + '-' + name
  writeFileSync(stem + '.character.json', writeCharacter(sheet))
  const rows = []
  let previous = Infinity
  for (const size of full || single ? sizes : ['medium'] as const) {
    for (const pose of !still && (full || single) ? ['stand', 'armsUp'] as const : ['stand'] as const) {
      const path = stem + '-' + size + '-' + (still ? 'still' : pose)
      const { glb, credits, maps } = await exportGLB(sheet, { size, pose, moves: still ? [] : undefined })
      const d = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + new DataView(glb.buffer).getUint32(12, true))))
      if (still && d.animations.some((a: { name: string }) => a.name === 'walk')) throw new Error('Unexpected walk')
      const garments: Record<string, number> = {}
      for (const m of d.meshes) if (['top', 'bottom', 'shoes', 'socks'].includes(m.name)) {
        garments[m.name] = 0
        for (const p of m.primitives) garments[m.name] += d.accessors[p.indices].count / 3
      }
      const duplicates = coincident(glb)
      const report = await validator.validateBytes(glb, { maxIssues: 50 })
      const { numErrors, numWarnings } = report.issues
      const triangles = Object.values(garments).reduce((s, n) => s + n, 0)
      const row = { body, name, index, size, pose, bytes: glb.length, garments, triangles, duplicates, numErrors, numWarnings }
      console.log(path, glb.length, triangles, numErrors, numWarnings)
      rows.push(row)
      if (numErrors || numWarnings || Object.keys(duplicates).length) {
        writeFileSync(path + '.report.json', JSON.stringify(report, null, 2))
        process.exitCode = 1
      }
      if (pose === 'stand') {
        if (glb.length >= previous) throw new Error('File grew at ' + path)
        previous = glb.length
      }
      if (full || single) writeFileSync(path + '.glb', glb)
      if (!still && full && size === 'close' && pose === 'stand') {
        writeFileSync(path + '.credits.txt', credits)
        for (const [target, map] of Object.entries(maps)) writeFileSync(path + '.' + target + '.json', JSON.stringify(map))
      }
    }
  }
  writeFileSync(stem + (still ? '.static.json' : '.results.json'), JSON.stringify({ source, node: process.version, validator: validator.version(), rows }, null, 2))
}
