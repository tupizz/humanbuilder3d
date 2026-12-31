import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { expect, test } from 'vitest'
import { createCharacter, writeCharacter } from '../../src/character/character.ts'

test.skipIf(process.platform === 'win32')('a short write preserves the previous model and its companions', () => {
  const dir = mkdtempSync(join(tmpdir(), 'replace-'))
  try {
    writeFileSync(join(dir, 'who.json'), writeCharacter(createCharacter({ person: { seed: 5 } })))
    const old = ['person.glb', 'person.godot.json', 'person.credits.txt']
    for (const name of old) writeFileSync(join(dir, name), 'previous ' + name)
    const before = readdirSync(dir)
    const result = spawnSync('sh', ['-c', 'ulimit -f 400 && exec "$@"', 'export-test', process.execPath,
      join(process.cwd(), 'tools/export/cli.ts'), 'who.json', 'person.glb', '--size', 'medium'], { cwd: dir, encoding: 'utf8' })
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/EFBIG|file too large/i)
    for (const name of old) expect(readFileSync(join(dir, name)).equals(Buffer.from('previous ' + name)), name).toBe(true)
    expect(readdirSync(dir)).toEqual(before)
  } finally { rmSync(dir, { recursive: true, force: true }) }
}, 90_000)
