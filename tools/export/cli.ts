#!/usr/bin/env node
import { mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { exportGLB, type ExportOptions } from '../../src/export/index.ts'

const usage = 'Usage: humanbuilder3d-export character.json person.glb [--size close|medium|far] [--expressions] [--moves walk|none] [--pose stand|armsUp]'

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { size: { type: 'string' }, expressions: { type: 'boolean' }, moves: { type: 'string' }, pose: { type: 'string' }, help: { type: 'boolean', short: 'h' } },
  })
  if (values.help) return console.log(usage)
  const [input, output] = positionals
  if (positionals.length !== 2 || !/\.glb$/i.test(output)) throw new Error(usage)
  const stem = output.slice(0, -4)
  const moves = values.moves === 'none' ? [] : values.moves?.split(',')
  const { glb, credits, maps, skipped, walkSpeed } = await exportGLB(await readFile(input, 'utf8'), {
    size: values.size as ExportOptions['size'], expressions: values.expressions, moves: moves as ExportOptions['moves'], pose: values.pose as ExportOptions['pose'],
  })
  const files = new Map<string, string | Uint8Array>([[stem + '.credits.txt', credits]])
  for (const [key, map] of Object.entries(maps)) files.set(stem + '.' + key + '.json', JSON.stringify(map, null, 2) + '\n')
  files.set(output, glb)
  if ([...files.keys()].some(f => resolve(f) === resolve(input))) throw new Error('Choose another output name. It would overwrite the character file.')
  // Stage every byte on the destination volume and replace the GLB last.
  const temp = await mkdtemp(join(dirname(output), '.humanbuilder3d-'))
  try {
    for (const [path, bytes] of files) await writeFile(join(temp, basename(path)), bytes)
    for (const path of files.keys()) await rename(join(temp, basename(path)), path)
  } finally { await rm(temp, { recursive: true, force: true }) }
  for (const { name, reason } of skipped) console.error(`Skipped "${name}". ${reason}`)
  if (walkSpeed !== undefined) console.log(`Walk target speed: ${walkSpeed.toFixed(3)} m/s`)
  console.log(`${output} (${glb.byteLength} bytes), ${stem}.credits.txt and four bone maps`)
}
main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
