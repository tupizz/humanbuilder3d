import { globSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createRng } from './rng.ts'

/** The second argument of every call, as written. */
function givenNames(code: string): string[] {
  const names: string[] = []
  for (const call of code.matchAll(/(?<!function )\bcreateRng\(/g)) {
    let depth = 0, from = -1, at = call.index + call[0].length
    for (; depth >= 0; at++) {
      if ('([{'.includes(code[at])) depth++
      if (')]}'.includes(code[at])) depth--
      if (code[at] === ',' && depth === 0 && from < 0) from = at + 1
    }
    if (from > 0) names.push(code.slice(from, at - 1).trim())
  }
  return names
}

test('no two names of draws differ only in their first letter, where neighbouring seeds would share them', () => {
  const names = new Set<string>()
  for (const file of globSync('{src,tools}/**/*.ts').filter((f) => !f.endsWith('.test.ts'))) {
    const code = readFileSync(file, 'utf8')
    for (const name of givenNames(code)) {
      if (/^['"`]/.test(name)) names.add(name.slice(1, -1))
      // a name handed on by a function: any word of the file may be it
      else for (const [, word] of code.matchAll(/['"`]([\w.${}/-]+)['"`]/g)) names.add(word)
    }
  }
  expect(names).toContain('person')
  const rests = new Map<string, string>(), clashes: string[] = []
  for (const name of names) {
    // a name that begins with something filled in must be told apart by what follows
    const rest = name.replace(/^(\$\{[^}]*\}|.)/, '')
    if (rests.has(rest)) clashes.push(`${rests.get(rest)} and ${name}`)
    rests.set(rest, name)
  }
  expect(clashes).toEqual([])
})

test('the rule is needed: with another first letter the next seed gives the same draws', () => {
  expect(createRng(1, 'a/x').next()).toBe(createRng(2, 'b/x').next())
  expect(createRng(1, 'xa').next()).not.toBe(createRng(2, 'xb').next())
})
