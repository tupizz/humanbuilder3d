// Builds the package and reads the public pages as a stranger would: the code compiles, the reference is that of today, the links lead somewhere.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { program as handOut, programFrom, programOf } from '../../site/code.ts'
import { EXAMPLES } from '../../site/pages.ts'
import { cast } from '../../src/character/cast/index.ts'
import { createCharacter, createPerson, toLink } from '../../src/index.ts'
import { BUILT, BY_NAME, example, examples, ON_NPM, pages, worded, wants } from './install.ts'
import { api, character, parameters } from './reference.ts'
import { links, PAGES, portuguese, program, snippets } from './snippets.ts'

const root = join(import.meta.dirname, '../..'), read = (...path: string[]) => readFileSync(join(root, ...path), 'utf8')
mkdirSync(join(root, 'out'), { recursive: true })
// inside the repository, so that three.js and its types are found
const made = mkdtempSync(join(root, 'out/docs-')), pack = join(made, 'node_modules/humanbuilder3d')
beforeAll(() => {
  mkdirSync(join(made, 'node_modules'))
  execFileSync(process.execPath, ['tools/library/build.ts', pack], { cwd: root, stdio: 'ignore' })
}, 120_000)
afterAll(() => rmSync(made, { recursive: true, force: true }))

const all = snippets(), of = (...langs: string[]) => all.filter((s) => langs.includes(s.lang))

describe('the public pages', () => {
  it('show code that compiles against the package', () => {
    const code = of('ts')
    expect(code.length).toBeGreaterThan(12)
    code.forEach((s, i) => writeFileSync(join(made, `${i}.ts`), program(s)))
    // what the site hands out: with options, walking, and as the text of an address
    const people = [createPerson({ seed: 7 }), createPerson({ seed: 5, skin: { melanin: 0.9 } })]
    const handed = [handOut(people[0], { seed: 7 }), handOut(people[0], { seed: 7 }, true), handOut(people[1], { seed: 5, skin: { melanin: 0.9 } }), handOut(people[1]), programOf(toLink(createCharacter({ name: "D'Ávila", person: people[0], move: { name: 'walk' } }))), programFrom(cast[0]), programFrom(cast[7], { height: 2.08, weight: 90, age: 50 }, true)]
    handed.forEach((text, i) => writeFileSync(join(made, `site-${i}.ts`), text))
    const flags = '--noEmit --strict --target es2023 --module esnext --moduleResolution bundler --lib es2023,dom,dom.iterable --types three --skipLibCheck'.split(' ')
    const { stdout } = spawnSync(join(root, 'node_modules/.bin/tsc'), ['--ignoreConfig', ...flags, ...code.map((_, i) => `${i}.ts`), ...handed.map((_, i) => `site-${i}.ts`)], { cwd: made, encoding: 'utf8' })
    const wrong = stdout.split('\n').filter(Boolean).map((l) => l.replace(/^(\d+)\.ts/, (_, i) => `${code[+i].page}:${code[+i].line}`))
    expect(wrong).toEqual([])
  })

  it('hand out the person that is on the page, from an address of any age', async () => {
    const { createPerson, fromQuery, toQuery } = await import(join(pack, JSON.parse(readFileSync(join(pack, 'package.json'), 'utf8')).exports['.'].import ?? '')) as typeof import('../../src/index.ts')
    /** what the line that adds the person asks for, run with the package */
    const given = (text: string) => { const asked = text.match(/people\.add\(([\s\S]*)\)\n$/)![1], who = new Function('fromQuery', `return ${asked}`)(fromQuery); return who.face ? who : createPerson(who) }
    const now = createPerson({ seed: 7 })
    for (const address of ['s=7', 's=7&age=61', 's=12&sex=0&h=1.62', 'gen=2&s=7', toQuery(now), toQuery(createPerson({ seed: 7, age: 61 })), toQuery({ ...now, traits: undefined })]) {
      const shown = fromQuery(address)
      expect(given(handOut(shown)), address).toEqual(shown)
    }
    expect(given(handOut(now, { seed: 7 }))).toEqual(now)
  })

  it('show no code in a language that nobody checks', () => {
    // the tests of examples and snippets in tools/library/try compile and run the tsx
    expect(all.filter((s) => !['ts', 'tsx', 'sh', 'js', 'json', 'html', 'css', 'text'].includes(s.lang)).map((s) => `${s.page}:${s.line} ${s.lang}`)).toEqual([])
    for (const s of of('json')) expect(() => JSON.parse(s.code), `${s.page}:${s.line}`).not.toThrow()
    for (const s of of('js')) {
      const file = join(made, 'one.mjs')
      writeFileSync(file, s.code)
      expect(spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' }).stderr, `${s.page}:${s.line}`).toBe('')
    }
  })

  it('name commands that exist', () => {
    const { scripts } = JSON.parse(read('package.json')) as { scripts: Record<string, string> }
    for (const s of of('sh')) for (const line of s.code.split('\n')) {
      const run = line.match(/^npm run ([\w:-]+)/)?.[1], where = `${s.page}:${s.line} ${line}`
      if (run) expect(s.page.startsWith('examples/') ? { ...scripts, dev: '' } : scripts, where).toHaveProperty(run)
    }
  })

  it('install the package in the one way that works today', () => {
    // tools/library/follow.ts types these commands, in the check `projects`
    const way = (ON_NPM ? BY_NAME : BUILT).split('\n'), gets = /\b(npm|npx|pnpm|yarn|bun)\b.*[\s/]humanbuilder3d(@|\.tgz|\/dist-lib|\s|$)|releases\/latest/, places = ['README.md', 'docs/install.md', 'docs/pt/install.md', 'docs/guide/start.md', 'docs/guide/pt/start.md']
    expect(all.flatMap((s) => s.code.split('\n').filter((line) => gets.test(line) && !way.includes(line)).map((line) => `${s.page}:${s.line} ${line}`))).toEqual([])
    for (const page of places) expect(read(page), page).toContain(`\n${way.join('\n')}\n`)
    for (const page of pages) expect(worded(page, read(page)), page).toBe(read(page))
    // the page of the examples on the site says the same as their README
    expect(of('sh').find((s) => s.page === 'examples/README.md')!.code).toBe(example('vite', 'npm run dev'))
  })

  it('give the same commands in both languages', () => {
    const typed = (page: string) => of('sh').filter((s) => s.page === page).map((s) => s.code)
    for (const page of ['guide/start', 'install']) expect(typed(`docs/${page.replace('/', '/pt/')}.md`.replace('docs/install', 'docs/pt/install')), page).toEqual(typed(`docs/${page}.md`))
  })

  it('are ready for the day the package is on npm', () => {
    for (const page of pages) expect(worded(page, read(page), true), page).not.toMatch(/dist-lib|install-links|0\.1\.0/)
  })

  it('hold the reference of the code as it is now', () => {
    expect(read('docs/parameters.md') === parameters(), 'docs/parameters.md is old: node tools/library/reference.ts').toBe(true)
    expect(read('docs/character.md') === character(), 'docs/character.md is old: node tools/library/reference.ts').toBe(true)
    expect(read('docs/api.md') === api(join(pack, 'types')), 'docs/api.md is old: node tools/library/reference.ts').toBe(true)
  })

  it('have links that lead somewhere', () => {
    const lost = links().filter(({ to }) => !/^(https?:|mailto:)/.test(to)).filter(({ page, to }) => {
      const [file, part] = to.split('#'), path = file ? resolve(root, dirname(page), file) : join(root, page)
      if (!existsSync(path)) return true
      return part !== undefined && !readFileSync(path, 'utf8').split('\n').some((l) => l.startsWith('#') && l.replace(/^#+ /, '').toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s/g, '-') === part)
    })
    expect(lost).toEqual([])
  })

  it('are spelled as in America', () => {
    const british = /\b\w*(licen[c]e|colour|[a-z]metre|\bmetre|\bgrey|centre|behaviour|favour|neighbour|fibre|catalogue|travell|labell|modell|cancell|moustache|programme\b|analyse|(organ|recogn|normal|optim|initial|visual|custom)is(e|ing|ation))\w*/gi
    const own = (text: string) => text.replace(/`[^`\n]*`|\]\([^)]*\)|https?:\S+/g, ' '), found: string[] = []
    const look = (name: string, text: string) => { for (const [word] of own(text).matchAll(british)) found.push(`${name}: ${word}`) }
    for (const page of [...PAGES.filter((p) => !portuguese(p)), 'LICENSE', 'NOTICE', 'THIRD_PARTY.md', 'site/demo.html']) look(page, read(page))
    for (const f of readdirSync(join(pack, 'types'), { recursive: true }) as string[]) if (/^(index|human\/(act|fields)|three\/\w+|crowd\/(crowd|lists|data)|person\/(url|person)|character\/(character|check|lists))\.d\.ts$/.test(f)) look(f, readFileSync(join(pack, 'types', f), 'utf8').replace(/^declare const SPELLED[^]*?^\}.*$/m, ''))
    for (const f of readdirSync(join(root, 'examples'), { recursive: true }) as string[]) if (/\.(tsx?|html|js|md)$/.test(f) && !/node_modules|\.next|dist/.test(f)) look(f, read('examples', f))
    expect(found).toEqual([])
  })
})

describe('the examples', () => {
  it('are all on the site', () => {
    expect([...EXAMPLES].sort()).toEqual([...examples].sort())
  })

  it('are all in the list, and take the package from where it is', () => {
    const list = read('examples/README.md'), { from, npmrc } = wants()
    expect(examples.length).toBeGreaterThan(3)
    for (const name of examples) {
      const { dependencies, scripts } = JSON.parse(read('examples', name, 'package.json')) as { dependencies: Record<string, string>; scripts: Record<string, string> }
      expect(list, name).toContain(`[${name}](${name})`)
      expect(dependencies.humanbuilder3d, name).toBe(from)
      expect(existsSync(join(root, 'examples', name, '.npmrc')) ? read('examples', name, '.npmrc') : null, name).toBe(npmrc)
      expect(dependencies.three, name).toMatch(/^\^0\.188\./)
      expect(Boolean(scripts.dev ?? scripts.start), name).toBe(true)
    }
  })
})
