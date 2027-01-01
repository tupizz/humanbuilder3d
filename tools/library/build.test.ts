import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'

test('the package build rejects compressed data without a source', () => {
  // Remove a single credit in a disposable checkout, leaving the real table intact.
  const root = join(import.meta.dirname, '../..'), copy = mkdtempSync(join(tmpdir(), 'credits-'))
  try {
    for (const file of ['src', 'docs', 'site', 'examples', 'node_modules', 'tsconfig.json', 'package.json', 'README.md', 'LICENSE', 'NOTICE'])
      symlinkSync(join(root, file), join(copy, file))
    mkdirSync(join(copy, 'tools'))
    // The package takes entries from other folders of tools too. Only the builder itself has to run from the copy.
    for (const tool of readdirSync(join(root, 'tools'))) if (tool !== 'library') symlinkSync(join(root, 'tools', tool), join(copy, 'tools', tool))
    cpSync(import.meta.dirname, join(copy, 'tools/library'), { recursive: true, filter: path => !path.endsWith('/try') })
    const file = 'src/clothes/front.i16.gz'
    writeFileSync(join(copy, 'THIRD_PARTY.md'), readFileSync(join(root, 'THIRD_PARTY.md'), 'utf8').replace(file, ''))
    const built = spawnSync(process.execPath, ['tools/library/build.ts'], { cwd: copy, encoding: 'utf8' })
    expect(built.status).not.toBe(0)
    expect(built.stderr).toContain(`THIRD_PARTY.md does not say where ${file} comes from`)
  } finally { rmSync(copy, { recursive: true, force: true }) }
}, 120_000)
