/** A small repository with a package that is made in no time, and the scripts of a release run on it as a workflow runs them. */
import { execFile, execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TOKEN, type Fake } from './fake.ts'
import { sha512 } from './npm.ts'

const FILES: Record<string, string> = {
  'dist/index.js': 'export const createPerson = (o) => ({ ...o })\n', 'types/index.d.ts': 'export declare const createPerson: (o: object) => object\n',
  LICENSE: 'MIT', NOTICE: 'notice', 'THIRD_PARTY.md': 'data', 'THIRD_PARTY_NOTICES.txt': 'terms', 'README.md': '# humanbuilder3d\n\n[Guide](https://github.com/tupizz/humanbuilder3d/blob/main/docs/guide.md)\n',
}
const manifest = (version: string) => ({
  name: 'humanbuilder3d', version, description: 'people', license: 'MIT', type: 'module', repository: { type: 'git', url: 'git+https://github.com/tupizz/humanbuilder3d.git' }, publishConfig: { access: 'public' },
  exports: { '.': { types: './types/index.d.ts', default: './dist/index.js' }, './package.json': './package.json' }, files: ['dist', 'types', 'NOTICE', 'THIRD_PARTY.md', 'THIRD_PARTY_NOTICES.txt'], peerDependencies: { three: '>=0.187.0 <0.189.0' },
})
/** stands in for tools/library/build.ts */
const BUILD = `// make({ index: 'src/index.ts', 'crowd-lists': 'src/crowd/lists.ts' })
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
const out = process.argv[2], { version } = JSON.parse(readFileSync('package.json', 'utf8')), files = JSON.parse(readFileSync('files.json', 'utf8'))
files['package.json'] = JSON.stringify({ ...files.manifest, version }); delete files.manifest
for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(out, f)), { recursive: true }); writeFileSync(join(out, f), text) }
`
const HERE = import.meta.dirname
const packed = (code: string) => {
  const dir = mkdtempSync(join(tmpdir(), 'release-three-'))
  try {
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'three', version: '0.188.0', type: 'module', main: 'index.js' }))
    writeFileSync(join(dir, 'index.js'), code)
    execFileSync('npm', ['pack', '--silent'], { cwd: dir, stdio: 'ignore' })
    return readFileSync(join(dir, 'three-0.188.0.tgz'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
const THREE = packed('export {}\n')
export const FIRST = 'feat: people'

export class Place {
  readonly dir = mkdtempSync(join(tmpdir(), 'release-test-'))
  constructor(version = '0.0.0', files: Record<string, string> = {}) {
    this.git('init', '-q', '-b', 'main')
    this.write('package.json', `${JSON.stringify({ name: 'humanbuilder3d', private: true, version }, null, 2)}\n`)
    this.write('package-lock.json', `${JSON.stringify({ name: 'humanbuilder3d', version, lockfileVersion: 3, packages: { '': { name: 'humanbuilder3d', version }, 'node_modules/other': { version }, 'node_modules/three': { version: '0.188.0', integrity: sha512(THREE) } } }, null, 2)}\n`)
    this.write('files.json', JSON.stringify({ manifest: manifest(version), ...FILES, ...files }))
    this.write('tools/library/build.ts', BUILD)
    this.write('docs/guide.md', '# Guide')
    this.write('.gitignore', 'out/\n')
    for (const f of ['src/index.ts', 'src/crowd/lists.ts']) this.write(f, '')
    this.write('src/index.ts', "export * from './body.ts'\n")
    this.write('src/body.ts', '')
    this.commit(FIRST)
  }
  write(file: string, text: string) { mkdirSync(join(this.dir, file, '..'), { recursive: true }); writeFileSync(join(this.dir, file), text) }
  read(file: string) { return readFileSync(join(this.dir, file), 'utf8') }
  git(...args: string[]) { return execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: this.dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }
  commit(message: string) { this.git('add', '-A'); this.git('commit', '-q', '--allow-empty', '-m', message); return this.head() }
  /** changes a file and commits it */
  change(message: string, file: string) { this.write(file, `${Math.random()}`); return this.commit(message) }
  head() { return this.git('rev-parse', 'HEAD') }
  /** the version and its notes, as `npm run release` leaves them, without going through it */
  version(version: string, notes = '- Something new.') {
    this.write('package.json', this.read('package.json').replace(/"version": "[^"]*"/, `"version": "${version}"`))
    this.write('CHANGELOG.md', `# Changelog\n\n## ${version} - 2027-01-01\n\n${notes}\n`)
    return this.commit(`chore(release): ${version}`)
  }

  /** node tools/release/<script> as a step of the workflow, with what it wrote for the next ones. `fake` is all it can reach. */
  async run(fake: Fake | null, script: string, args: string[] = [], env: Record<string, string> = {}) {
    const box = mkdtempSync(join(tmpdir(), 'release-step-')), output = join(box, 'output'), summary = join(box, 'summary'), rc = join(box, 'npmrc')
    for (const f of [output, summary]) writeFileSync(f, '')
    writeFileSync(rc, fake ? `//${new URL(fake.address).host}/:_authToken=${TOKEN}\n` : '')
    const at = { cwd: this.dir, env: { PATH: process.env.PATH!, HOME: box, npm_config_cache: join(tmpdir(), 'release-test-cache'), npm_config_userconfig: rc, npm_config_update_notifier: 'false', npm_config_fetch_retry_mintimeout: '50', npm_config_fetch_retry_maxtimeout: '100', RELEASE_WAIT_MS: '10', GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: 'push', GITHUB_SHA: this.head(), GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary, ...fake?.env, ...env } }
    const { code, said } = await new Promise<{ code: number; said: string }>((ok) => execFile(process.execPath, [join(HERE, script), ...args], at, (e, o, x) => ok({ code: e ? Number(e.code) || 1 : 0, said: o + x })))
    const told = Object.fromEntries(readFileSync(output, 'utf8').split('\n').filter(Boolean).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]))
    const result = { code, said, out: told as Record<string, string>, summary: readFileSync(summary, 'utf8') }
    rmSync(box, { recursive: true, force: true })
    return result
  }
  remove() { rmSync(this.dir, { recursive: true, force: true }) }
}
/** Puts a three.js of one line on npm, so that no test needs the network. With other `code` it is not the one that the package-lock.json of a Place knows. */
export const three = (fake: Fake, code?: string) => void fake.add('three', '0.188.0', { name: 'three', type: 'module', main: 'index.js' }, code ? packed(code) : THREE)
