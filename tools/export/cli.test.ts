import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { expect, test } from 'vitest'
import { coincident } from './coincident.ts'
import { createCharacter, writeCharacter } from '../../src/character/character.ts'

test('the terminal works offline, refuses CMU clips and writes the model, credits and maps beside each other', () => {
  const dir = mkdtempSync(join(tmpdir(), 'export-'))
  try {
    const run = (...args: string[]) => spawnSync(process.execPath, [join(process.cwd(), 'tools/export/cli.ts'), 'who.json', 'person.glb', ...args], { cwd: dir, encoding: 'utf8' })
    writeFileSync(join(dir, 'who.json'), writeCharacter(createCharacter({ person: { seed: 5 } })))
    const failed = run('--moves', 'run')
    expect(failed.status).toBe(1)
    expect(failed.stderr).toContain('CMU')
    expect(readdirSync(dir)).toEqual(['who.json'])
    const made = run('--size', 'far', '--moves', 'none')
    expect(made.stderr).toBe('')
    expect(made.status).toBe(0)
    const normal = run('--size', 'far')
    expect(normal.status).toBe(0)
    for (const name of ['run', 'crouch']) expect(normal.stderr).toMatch(new RegExp(name + '.*CMU'))
    const file = readFileSync(join(dir, 'person.glb'))
    expect(coincident(file)).toEqual({})
    expect(file.subarray(0, 4).toString()).toBe('glTF')
    expect(readFileSync(join(dir, 'person.credits.txt'), 'utf8')).toContain('Apache License')
    for (const key of ['blender', 'unity', 'unreal', 'godot']) {
      const map = JSON.parse(readFileSync(join(dir, 'person.' + key + '.json'), 'utf8'))
      expect(Object.values(map)).toContain('pelvis')
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
