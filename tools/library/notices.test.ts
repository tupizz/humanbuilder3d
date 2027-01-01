// Builds the package and the public page, and looks in both for the terms of everything that THIRD_PARTY.md names.
import { execFile, execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { maps } from '../../src/clothes/maps.ts'

const root = join(import.meta.dirname, '../..'), made = mkdtempSync(join(tmpdir(), 'notices-')), pack = join(made, 'package'), page = join(made, 'page')
const read = (...path: string[]) => readFileSync(join(...path), 'utf8'), plain = (text: string) => text.replace(/^\uFEFF/, '').replace(/(?<=\s|^)[=-]{5,}(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim()
/** What somebody reads on a page of HTML, with the address of every link beside its words. */
const readable = (html: string) => plain(html.replace(/<style>[^]*?<\/style>/g, '').replace(/<a href="(https?:[^"]+)">([^]*?)<\/a>/g, (_, url, words) => (words === url ? url : `[${words}](${url})`)).replace(/<\/?(p|h\d|hr|dt|dd|dl|section|nav)\b[^>]*>/g, ' ').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'))

const told = read(root, 'THIRD_PARTY.md'), rows = told.split('\n').filter((l) => l.startsWith('| ') && !/^\| (File|---)/.test(l)).map((l) => {
  const [file, place, from, changed, terms, texts] = l.split('|').slice(1, -1).map((c) => c.trim())
  return { file, place, from, changed, terms, texts: [...texts.matchAll(/`([^`]+\.txt)`/g)].map((m) => m[1]), links: [...from.matchAll(/\]\((https:[^)]+)\)/g)].map((m) => m[1]) }
})
const shipped = rows.filter((r) => !r.place.startsWith('not in it')), onPage = rows.filter((r) => r.texts.length)
const named = new Set([...told.matchAll(/`([^`]+)`/g)].map((m) => m[1]))
/** Words that only the license itself has, and not somebody who names it. */
const WORDS: Record<string, string> = {
  'Apache 2.0': 'TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION 1. Definitions.',
  MIT: 'Permission is hereby granted, free of charge, to any person obtaining a copy',
  'CC BY 4.0': 'Section 1 -- Definitions.',
  'OFL 1.1': 'SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007',
  CMU: 'you may not resell this data directly, even in converted form.',
}
const licensesIn = (terms: string) => Object.keys(WORDS).filter((name) => terms.includes(name))
/** Where a text lies in the repository: with the others, or beside its data. */
const original = (name: string) => {
  const beside = (readdirSync(join(root, 'src'), { recursive: true }) as string[]).filter((f) => f.endsWith(`/${name}`)).map((f) => join(root, 'src', f))
  return [join(root, 'docs/licences', name), ...beside].find(existsSync)
}

let inPackage = '', inPage = '', inFile = ''
beforeAll(async () => {
  const run = promisify(execFile), at = { cwd: root }
  await Promise.all([run(process.execPath, ['tools/library/build.ts', pack], at), run(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', page, '--logLevel', 'error'], at)])
  inPackage = plain(read(pack, 'THIRD_PARTY_NOTICES.txt'))
  const link = read(page, 'demo.html').match(/<a id="licenses" href="([^"]+)"/)?.[1]
  expect(link, 'the page links to its licenses').toBeDefined()
  inPage = readable(read(page, `${link}.html`))
  inFile = plain(read(page, 'licenses.txt'))
}, 120_000)
afterAll(() => rmSync(made, { recursive: true, force: true }))

describe('the terms of what other people made', () => {
  it('credits the MHR clothing maps in the source list and in the package that ships them', () => {
    const blocks = Object.values(maps).flat()
    const chunks = readdirSync(join(pack, 'dist')).filter(file => file.endsWith('.js') && read(pack, 'dist', file).includes(blocks[0]))
    expect(chunks).toHaveLength(1)
    const code = read(pack, 'dist', chunks[0])
    expect(blocks.every(block => code.includes(block))).toBe(true)
    expect(read(pack, 'dist/three.js')).toContain('./' + chunks[0])
    for (const text of [read(root, 'docs/SOURCES.md'), read(pack, 'licenses/mhr.txt'), inPackage])
      expect(text.includes('src/clothes/maps.ts')).toBe(true)
  })

  it('are named for every kind of license', () => {
    expect(new Set(rows.flatMap((r) => licensesIn(r.terms)))).toEqual(new Set(Object.keys(WORDS)))
    for (const r of rows) if (!/CC0|CC BY-SA/.test(r.terms)) expect(licensesIn(r.terms), r.file).not.toEqual([])
  })

  it('are given for every data file, and no row is left over', () => {
    const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'src', 'tools'], { cwd: root, encoding: 'utf8' }).split('\n').filter((f) => f && !f.startsWith('tools/library/') && existsSync(join(root, f)))
    /** A module that is more numbers than words holds data, and so does a very long one. */
    const isData = (f: string) => {
      if (f.endsWith('/tsconfig.json') || f.endsWith('/.gitignore')) return false
      if (!f.endsWith('.ts')) return !/\.(md|py|sh|html|css|txt|gd|godot)$/.test(f)
      const text = read(root, f), numbers = text.match(/(?<![\w.])-?\d+\.?\d*/g)?.length ?? 0, words = text.match(/[A-Za-z_]\w*/g)?.length ?? 0
      return (numbers > 60 && numbers > words) || text.length > 150_000
    }
    const data = files.filter(isData)
    expect(data.length).toBeGreaterThan(12)
    expect(data.filter((f) => !named.has(f)), 'data files that THIRD_PARTY.md does not name').toEqual([])
    const gone = rows.filter((r) => r.place !== 'later').flatMap((r) => [...r.file.matchAll(/`([^`]+)`/g)].map((m) => m[1])).filter((f) => !existsSync(join(root, f)))
    expect(gone, 'files it names that are not there').toEqual([])
  })

  it('say for CC BY who made it, where it is, where the license is and what we changed', () => {
    const credited = rows.filter((r) => /CC BY 4\.0/.test(r.terms))
    expect(credited).toHaveLength(5)
    for (const r of credited) {
      expect(r.links.some((l) => l.startsWith('https://doi.org/')), r.file).toBe(true)
      expect(r.terms).toContain('https://creativecommons.org/licenses/by/4.0/')
      expect(r.changed.length).toBeGreaterThan(20)
      const people = r.from.split('): ')[1].split(/, | and /)
      expect(people.length).toBeGreaterThan(2)
      for (const text of [inPackage, inPage, inFile]) {
        expect(text).toContain('https://creativecommons.org/licenses/by/4.0/')
        // the credit of this data set alone: from its address to the next one
        const credit = text.split(r.links.find((l) => l.startsWith('https://doi.org/'))!)[1].split('https://')[0]
        for (const words of [...people, r.changed.slice(3)]) expect(credit, r.file).toContain(words)
      }
    }
  })

  it('keep the data out of our MIT license', () => {
    for (const file of ['LICENSE', 'README.md', 'THIRD_PARTY.md']) {
      const text = plain(read(root, file))
      expect(text, file).toMatch(/license of its source/)
      expect(text, file).toMatch(/CMU/)
    }
    expect(plain(read(pack, 'LICENSE'))).toMatch(/may not be sold as data/)
  })

  for (const [where, which, text] of [['package', shipped, () => inPackage], ['page', onPage, () => inPage], ['page as text', onPage, () => inFile]] as const)
    for (const r of which)
      it(`${where}: ${r.file}, ${r.terms}`, () => {
        expect(r.texts, 'THIRD_PARTY.md names a text').not.toEqual([])
        const whole = r.texts.map((name) => {
          const file = original(name)
          expect(file, `${name} is in the repository`).toBeDefined()
          return plain(readFileSync(file!, 'utf8'))
        })
        for (const one of whole) expect(text().includes(one), 'the whole text is there').toBe(true)
        for (const name of licensesIn(r.terms)) expect(whole.some((one) => one.includes(WORDS[name])), `${name} is given in full`).toBe(true)
        for (const link of r.links) expect(text(), 'the source is named').toContain(link)
      })

  it('lie in the package one by one as well, and npm takes them along', () => {
    const { files } = JSON.parse(read(pack, 'package.json')) as { files: string[] }
    expect(files).toEqual(expect.arrayContaining(['licenses', 'NOTICE', 'THIRD_PARTY.md', 'THIRD_PARTY_NOTICES.txt']))
    for (const name of new Set(shipped.flatMap((r) => r.texts))) expect(existsSync(join(pack, 'licenses', name)), name).toBe(true)
  })

  it('leave the tables of the CIE out of both', () => {
    const [x, y] = [read(root, 'tools/skin/cie.ts').match(/zBar = \[([^\]]+)/)![1], read(root, 'tools/skin/cie.ts').match(/d65 = \[([^\]]+)/)![1]].map((list) => list.split(',').slice(3, 7).map(Number).join())
    const code = [join(pack, 'dist'), join(page, 'assets')].flatMap((dir) => readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => read(dir, f)))
    expect(code.length).toBeGreaterThan(3)
    for (const text of code) for (const run of [x, y]) expect(text.includes(run)).toBe(false)
  })
})
