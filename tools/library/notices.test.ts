// Builds the package and the public page, and looks in both for the terms of everything that THIRD_PARTY.md names.
import { execFile } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const root = join(import.meta.dirname, '../..'), made = mkdtempSync(join(tmpdir(), 'notices-')), pack = join(made, 'package'), page = join(made, 'page')
const read = (...path: string[]) => readFileSync(join(...path), 'utf8'), plain = (text: string) => text.replace(/^\uFEFF/, '').replace(/\s+/g, ' ').trim()

const rows = read(root, 'THIRD_PARTY.md').split('\n').filter((l) => l.startsWith('| ') && !/^\| (File|---)/.test(l)).map((l) => {
  const [file, place, from, terms, texts] = l.split('|').slice(1, -1).map((c) => c.trim())
  return { file, place, terms, texts: [...texts.matchAll(/`([^`]+\.txt)`/g)].map((m) => m[1]), links: [...from.matchAll(/\]\((https:[^)]+)\)/g)].map((m) => m[1]) }
})
const shipped = rows.filter((r) => !r.place.startsWith('not in it')), onPage = rows.filter((r) => r.texts.length)
/** Words that only the licence itself has, and not somebody who names it. */
const WORDS: Record<string, string> = {
  'Apache 2.0': 'TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION 1. Definitions.',
  MIT: 'Permission is hereby granted, free of charge, to any person obtaining a copy',
  'CC BY 4.0': 'Section 1 -- Definitions.',
}
const licencesIn = (terms: string) => Object.keys(WORDS).filter((name) => terms.includes(name))
/** Where a text lies in the repository: with the others, or beside its data. */
const original = (name: string) => {
  const beside = (readdirSync(join(root, 'src'), { recursive: true }) as string[]).filter((f) => f.endsWith(`/${name}`)).map((f) => join(root, 'src', f))
  return [join(root, 'docs/licences', name), ...beside].find(existsSync)
}

let inPackage = '', inPage = ''
beforeAll(async () => {
  const run = promisify(execFile), at = { cwd: root }
  await Promise.all([run(process.execPath, ['tools/library/build.ts', pack], at), run(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', page, '--logLevel', 'error'], at)])
  inPackage = plain(read(pack, 'THIRD_PARTY_NOTICES.txt'))
  const link = read(page, 'index.html').match(/<a id="licences" href="([^"]+)"/)?.[1]
  expect(link, 'the page links to its licences').toBeDefined()
  inPage = plain(read(page, link!))
}, 120_000)
afterAll(() => rmSync(made, { recursive: true, force: true }))

describe('the terms of what other people made', () => {
  it('are named for every kind of licence', () => {
    expect(new Set(rows.flatMap((r) => licencesIn(r.terms)))).toEqual(new Set(Object.keys(WORDS)))
    for (const r of rows) if (!/CC0|CC BY-SA/.test(r.terms)) expect(licencesIn(r.terms), r.file).not.toEqual([])
  })

  for (const [where, which, text] of [['package', shipped, () => inPackage], ['page', onPage, () => inPage]] as const)
    for (const r of which)
      it(`${where}: ${r.file}, ${r.terms}`, () => {
        expect(r.texts, 'THIRD_PARTY.md names a text').not.toEqual([])
        const whole = r.texts.map((name) => {
          const file = original(name)
          expect(file, `${name} is in the repository`).toBeDefined()
          return plain(readFileSync(file!, 'utf8'))
        })
        for (const one of whole) expect(text().includes(one), 'the whole text is there').toBe(true)
        for (const name of licencesIn(r.terms)) expect(whole.some((one) => one.includes(WORDS[name])), `${name} is given in full`).toBe(true)
        for (const link of r.links) expect(text(), 'the source is named').toContain(link)
      })

  it('lie in the package one by one as well, and npm takes them along', () => {
    const { files } = JSON.parse(read(pack, 'package.json')) as { files: string[] }
    expect(files).toEqual(expect.arrayContaining(['licences', 'NOTICE', 'THIRD_PARTY.md', 'THIRD_PARTY_NOTICES.txt']))
    for (const name of new Set(shipped.flatMap((r) => r.texts))) expect(existsSync(join(pack, 'licences', name)), name).toBe(true)
  })

  it('leave the tables of the CIE out of both', () => {
    const [x, y] = [read(root, 'tools/skin/cie.ts').match(/zBar = \[([^\]]+)/)![1], read(root, 'tools/skin/cie.ts').match(/d65 = \[([^\]]+)/)![1]].map((list) => list.split(',').slice(3, 7).map(Number).join())
    const code = [join(pack, 'dist'), join(page, 'assets')].flatMap((dir) => readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => read(dir, f)))
    expect(code.length).toBeGreaterThan(3)
    for (const text of code) for (const run of [x, y]) expect(text.includes(run)).toBe(false)
  })
})
