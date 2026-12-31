// What may not travel in the package, tried on a package that is well and then has one thing wrong with it.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { inspect } from './inspect.ts'

const root = join(import.meta.dirname, '../..'), made = mkdtempSync(join(tmpdir(), 'inspect-')), pack = join(made, 'package')
beforeAll(() => void execFileSync(process.execPath, ['tools/library/build.ts', pack], { cwd: root, stdio: 'ignore' }), 120_000)
afterAll(() => rmSync(made, { recursive: true, force: true }))

/** what is found once `text` stands in `file` */
const wrong = (file: string, text: string | Buffer) => {
  const dir = mkdtempSync(join(made, 'one-'))
  execFileSync('cp', ['-R', `${pack}/.`, dir])
  mkdirSync(join(dir, file, '..'), { recursive: true })
  writeFileSync(join(dir, file), text)
  return inspect(dir, root).join('\n')
}
const manifest = (change: object) => JSON.stringify({ ...JSON.parse(execFileSync('cat', [join(pack, 'package.json')], { encoding: 'utf8' })), ...change })
/** made up, in the lengths and with the signs that GitHub and npm give them */
const KEYS = [['a key of npm', 'dist/index.js', `npm_${'a1B2'.repeat(9)}`], ['a key of GitHub', 'dist/index.js', `ghp_${'a1B2'.repeat(9)}`], ['a key of a workflow', 'dist/index.js', `ghs_123456_${'a1B2'.repeat(9)}.${'a1B2'.repeat(30)}.${'a1B2'.repeat(12)}`], ['a key for one repository', 'NOTICE', `github_pat_${'a1B2'.repeat(20)}`]]

describe('the package', () => {
  it('of today is well', () => expect(inspect(pack, root)).toEqual([]))

  it.each([
    { other: './dist/export-cli.js' },
    { 'humanbuilder3d-export': './dist/index.js' },
    { 'humanbuilder3d-export': './dist/export-cli.js', extra: './dist/export-cli.js' },
    './dist/export-cli.js',
  ])('refuses another command or executable in bin %j', bin => {
    expect(wrong('package.json', manifest({ bin }))).toContain('package.json')
  })

  it.each(['dist/maps/extra.json', 'dist/data/other.txt', 'dist/export-other.js'])('refuses %s', file => {
    expect(wrong(file, '')).toContain(file)
  })

  it.each([
    ['a test', 'dist/body.test.js', ''], ['code that no door leads to', 'dist/extra.js', ''], ['a picture', 'dist/people.jpg', ''], ['a source', 'src/index.ts', ''], ['a map of the sources', 'dist/index.js.map', '{}'], ['settings', '.npmrc', ''], ['a note to ourselves', 'types/notes.md', ''],
    ['a picture inside the code', 'dist/index.js', 'x="data:image/png;base64,iVBORw0KGgo"'],
    ['a folder of a Mac', 'dist/index.js', '/Users/somebody/people'], ['a folder of Linux', 'types/index.d.ts', '// /home/runner/work/people'], ['a folder of Windows', 'dist/index.js', 'C:\\Users\\somebody'], ['this home', 'dist/cast.js', homedir()], ['a temporary folder', 'NOTICE', 'made in /private/var/folders/x'],
    ['an address of e-mail', 'NOTICE', 'somebody@example.com'], ...KEYS,
  ])('may not hold %s', (_, file, text) => expect(wrong(file, text)).toContain(file))

  it.each([['a folder of a Mac', '/Users/somebody/people'], ['a key', KEYS[2][2]]])('may not hold %s among numbers', (_, text) => {
    const numbers = Buffer.from(Float32Array.from({ length: 4000 }, (_, i) => Math.sin(i)).buffer)
    expect(wrong('dist/data/more.bin', Buffer.concat([numbers, Buffer.from(text), numbers]))).toContain('dist/data/more.bin holds a')
    expect(wrong('dist/data/more.bin', numbers)).toBe('')
  })

  it.each([['an address of e-mail', 'NOTICE', 'somebody@example.com'], ['a folder of a Mac', 'dist/index.js', '/Users/somebody/people'], ...KEYS])('names the file and not the words for %s, because everybody can read the run', (_, file, text) => {
    const found = wrong(file, `x = "${text}"`)
    expect(found).toContain(`${file} holds a`)
    expect(found).not.toContain(text)
    expect(found).not.toMatch(/somebody|a1B2/)
  })

  it.each([
    ['private', { private: true }], ['a script that runs at the installation', { scripts: { postinstall: 'node x.js' } }], ['a package it needs', { dependencies: { left: '1' } }], ['another repository', { repository: { type: 'git', url: 'git+https://github.com/Tupizz/humanbuilder3d.git' } }],
    ['no word on who may see it', { publishConfig: undefined }], ['a registry of its own', { publishConfig: { access: 'public', registry: 'https://example.com' } }], ['a door to a file that is not there', { exports: { '.': './dist/gone.js' } }], ['no license', { license: undefined }],
  ])('may not have %s', (_, change) => expect(wrong('package.json', manifest(change))).toContain('package.json'))

  it.each([
    ['to a file that is not in the repository', '[x](https://github.com/tupizz/humanbuilder3d/blob/main/docs/gone.md)'], ['to a neighbor it left behind', '[x](docs/install.md)'], ['to a neighbor, in HTML', '<img src="docs/people.jpg">'],
  ])('may not have a README with a link %s', (_, text) => expect(wrong('README.md', text)).toContain('README.md'))

  it('may not come without its terms', () => {
    const dir = mkdtempSync(join(made, 'less-'))
    execFileSync('cp', ['-R', `${pack}/.`, dir])
    rmSync(join(dir, 'THIRD_PARTY_NOTICES.txt'))
    expect(inspect(dir, root).join()).toContain('THIRD_PARTY_NOTICES.txt')
  })
})
