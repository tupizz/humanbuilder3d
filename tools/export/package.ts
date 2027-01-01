/** From the repository root, under the calculation queue. Exercise the public API and binary without any CMU files. */
import { deepStrictEqual, ok } from 'node:assert'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { rolldown } from 'rolldown'

mkdirSync('out', { recursive: true })
const dir = mkdtempSync(join(process.cwd(), 'out/consumer-')), pack = join(dir, 'node_modules/humanbuilder3d')
try {
  execFileSync(process.execPath, ['tools/library/build.ts', pack], { stdio: ['ignore', 'ignore', 'inherit'] })
  const built = JSON.parse(readFileSync(join(pack, 'package.json'), 'utf8'))
  const web = await rolldown({
    input: join(pack, built.exports['./export'].default), platform: 'browser',
    plugins: [{
      name: 'browser-only',
      resolveId(id) {
        if (id.startsWith('node:')) throw new Error('Browser bundle imports ' + id)
        return null
      },
    }],
  })
  try {
    const { output } = await web.generate({ format: 'esm' })
    // Rolldown preserves the Vite ignore comment on unresolved dynamic imports. Other bundlers still follow them.
    for (const chunk of output) if (chunk.type === 'chunk') {
      ok(!/\bimport\s*\(\s*(?:\/\*[^*]*\*\/\s*)?[`'"]node:/.test(chunk.code), 'Unresolved Node import in the browser bundle.')
    }
    ok(output.some(chunk => chunk.type === 'chunk' && chunk.exports.includes('exportGLB')))
  } finally { await web.close() }
  console.log('Bundled the installed export entry for the browser.')
  for (const file of ['run.json', 'acts.json', 'steps.json']) rmSync(join(pack, 'dist/data', file))
  writeFileSync(join(dir, 'example.ts'), `import { createCharacter, writeCharacter } from 'humanbuilder3d'
import { exportGLB, boneMaps } from 'humanbuilder3d/export'
import { writeFileSync } from 'node:fs'
const who = createCharacter({
  person: { seed: 141 }, move: { name: 'walk', speed: 1.5 },
  clothes: {
    top: { piece: 'turtleneck', pattern: 'stripes' }, bottom: { piece: 'shorts', pattern: 'plaid' },
    socks: { piece: 'knee' }, shoes: { piece: 'sneakers', pattern: 'blocks' },
  },
})
const result = await exportGLB(who, { size: 'medium' })
writeFileSync('from-api.glb', result.glb)
writeFileSync('who.json', writeCharacter(who))
console.log(JSON.stringify(boneMaps()))
`)
  execFileSync(join(process.cwd(), 'node_modules/.bin/tsc'), ['--ignoreConfig', '--noEmit', '--strict', '--target', 'es2023', '--module', 'esnext', '--moduleResolution', 'bundler', '--types', 'node', '--skipLibCheck', 'example.ts'], { cwd: dir, stdio: 'inherit' })
  const maps = JSON.parse(execFileSync(process.execPath, ['example.ts'], { cwd: dir, encoding: 'utf8' }))
  const cli = join(pack, built.bin['humanbuilder3d-export'])
  execFileSync(cli, ['who.json', 'out.glb', '--size', 'medium'], { cwd: dir, stdio: 'inherit' })
  const file = readFileSync(join(dir, 'out.glb'))
  ok(file.equals(readFileSync(join(dir, 'from-api.glb'))), 'The CLI and entry must write identical bytes.')
  for (const [key, map] of Object.entries(maps)) {
    for (const path of [join(dir, 'out.' + key + '.json'), join(pack, 'dist/maps', key + '.json')]) deepStrictEqual(JSON.parse(readFileSync(path, 'utf8')), map)
  }
  for (const name of ['run', 'crouch']) {
    const denied = spawnSync(cli, ['who.json', 'out.glb', '--moves', name], { cwd: dir, encoding: 'utf8' })
    ok(denied.status === 1 && /CMU/.test(denied.stderr))
    ok(file.equals(readFileSync(join(dir, 'out.glb'))))
  }
  console.log('Installed types, all four maps, identical API and CLI files, restricted requests refused without overwriting. No CMU file present.')
} finally { rmSync(dir, { recursive: true, force: true }) }
