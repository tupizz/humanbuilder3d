/** Nobody outside this folder makes the old engine move by itself: there is one door, `move`, and it is `moves.ts`. */
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { expect, test } from 'vitest'

const src = join(import.meta.dirname, '..')
const code = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).map((f) => join(src, f))
/** makes one, or has the class itself in hand: a type alone does no harm */
const around = (text: string) => /\bnew\s+(Mover|Learned)\b/.test(text) || [...text.matchAll(/import\s*(type\s*)?\{([^}]*)\}\s*from\s*'[^']*motion\/(?:mover|walk|real\/[a-z]+)\.ts'/g)].some(([, type, names]) => !type && names.split(',').some((n) => /^\s*(Mover|Learned|People)\b/.test(n)))

test('everybody who moves comes through the one door', () => {
  const outside = code.filter((f) => !relative(src, f).startsWith('motion/'))
  expect(outside.length).toBeGreaterThan(50)
  expect(outside.filter((f) => around(readFileSync(f, 'utf8'))).map((f) => relative(src, f))).toEqual([])
  // steady walking lives in here and is what the tab of the body shows
  expect(around(readFileSync(join(src, 'motion/walk.ts'), 'utf8'))).toBe(false)
})

test('that is noticed however it is written', () => {
  for (const text of ["const m = new Mover(rig, person)", "import { Mover, type Command } from '../motion/mover.ts'", "import { Mover as Engine } from '../../motion/mover.ts'"]) expect(around(text)).toBe(true)
  expect(around("import type { Mover } from '../motion/mover.ts'")).toBe(false)
  expect(around("import { type Command, type Mover } from '../motion/mover.ts'")).toBe(false)
})
