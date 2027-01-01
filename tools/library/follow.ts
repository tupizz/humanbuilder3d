/**
 * node tools/library/follow.ts <empty folder outside the repository> : does what README.md, the guide and examples/README.md tell a stranger to do.
 * Every command runs as it stands on the page, in the order of the page, in an empty folder and with an empty HOME: no login, no key and no setting of whoever runs this.
 *
 * Two things are played, and no line is changed for them:
 * - `git clone` of our address. Git is told to take the last commit of this checkout for it, so GitHub does not have to be there, and what is not committed is not in it.
 * - npm passes every package on but ours. Until ON_NPM it does not know our name, whoever may have it; from then on it gives the package of dist-lib under that name.
 * Any other address on a page ends this with an error.
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { existsSync, globSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { REPO } from '../../site/address.ts'
import { fake } from '../release/fake.ts'
import { examples, ON_NPM } from './install.ts'
import { snippets, type Snippet } from './snippets.ts'

const root = join(import.meta.dirname, '../..'), to = resolve(process.argv[2]), home = join(to, 'home')
mkdirSync(home, { recursive: true })
writeFileSync(join(home, '.gitconfig'), `[url "file://${root}"]\n\tinsteadOf = ${REPO}\n`)
const npm = await fake({ pass: true })
if (ON_NPM) {
  const made = JSON.parse(readFileSync(join(root, 'dist-lib/package.json'), 'utf8')) as { name: string; version: string }
  execFileSync('npm', ['pack', join(root, 'dist-lib'), '--pack-destination', to, '--silent'])
  npm.add(made.name, made.version, made, readFileSync(join(to, `${made.name}-${made.version}.tgz`)))
}
const ENV = {
  PATH: process.env.PATH, HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', npm_config_registry: npm.env.npm_config_registry,
  // what was downloaded before is not downloaded again
  npm_config_cache: execFileSync('npm', ['config', 'get', 'cache'], { encoding: 'utf8' }).trim(), npm_config_update_notifier: 'false', NEXT_TELEMETRY_DISABLED: '1',
}

/** A command that goes on until it is stopped, and says the address of its page. */
const SERVES = /^(npx vite|npm run dev|npm start)$/
/** Runs the lines of one block in one shell, as somebody types them, and says where that shell ends up. */
async function type(who: string, lines: string[], cwd: string): Promise<string> {
  for (const line of lines) {
    console.log(`${who} $ ${line}`)
    if (/https?:/.test(line) && !line.startsWith(`git clone --depth 1 ${REPO}`)) throw new Error(`${who}: "${line}" needs an address that is neither our repository nor npm`)
  }
  const last = lines.at(-1)!, serves = SERVES.test(last), where = join(to, `${who.replace(/\W/g, '-')}.cwd`)
  let said = ''
  // what serves runs in the folder where the lines before it ended
  const start = (code: string, at: string) => { const p = spawn('sh', ['-ec', code], { cwd: at, env: ENV, detached: true, stdio: ['ignore', 'pipe', 'pipe'] }); for (const s of [p.stdout, p.stderr]) s.on('data', (d) => (said += d)); return p }
  const ended = (p: ChildProcess) => new Promise<number>((ok) => p.on('close', (code) => ok(code ?? 1)))
  const before = serves ? lines.slice(0, -1) : lines
  if (await ended(start(`${before.join('\n')}\npwd > '${where}'`, cwd))) throw new Error(`${who} failed:\n${said.slice(-3000)}`)
  const at = readFileSync(where, 'utf8').trim()
  if (!serves) return at
  const p = start(last, at), end = ended(p)
  try {
    for (let i = 0; ; i++) {
      const address = said.replace(/\x1b\[[\d;]*m/g, '').match(/http:\/\/localhost:\d+/)?.[0], page = address && await fetch(address).then((r) => (r.ok ? r.text() : ''), () => '')
      if (page && /<canvas|<script/.test(page)) return at
      if (i > 120 || p.exitCode !== null) throw new Error(`${who}: "${last}" shows no page:\n${said.slice(-3000)}`)
      await new Promise((ok) => setTimeout(ok, 500))
    }
  } finally {
    try { process.kill(-p.pid!) } catch { /* it ended by itself */ }
    await end
  }
}
/** The package is a copy, and the one that this commit builds. */
function ours(who: string, project: string) {
  const pack = join(project, 'node_modules/humanbuilder3d'), from = [join(project, '../humanbuilder3d/dist-lib'), join(project, '../../dist-lib'), join(root, 'dist-lib')].find((d) => existsSync(d))!
  if (lstatSync(pack).isSymbolicLink()) throw new Error(`${who}: the package is a link, and finds another three.js`)
  for (const f of globSync('dist/*.js', { cwd: from })) if (!readFileSync(join(from, f)).equals(readFileSync(join(pack, f)))) throw new Error(`${who}: ${f} is not the one of this commit`)
}
const lines = (s: Snippet) => s.code.split('\n').filter(Boolean)
const of = (page: string) => snippets().filter((s) => s.page === page)
const empty = (name: string) => { const dir = join(to, name); mkdirSync(dir); return dir }

/** README.md says "in the folder of your project", so here is one: a page with a canvas that has a height, and the code of the README in it. */
async function readme() {
  const [install, code] = of('README.md'), project = join(empty('readme'), 'project')
  mkdirSync(project)
  writeFileSync(join(project, 'package.json'), '{ "private": true, "type": "module" }\n')
  await type('README.md', lines(install), project)
  ours('README.md', project)
  writeFileSync(join(project, 'index.html'), '<!doctype html><meta charset="utf-8"><style>body{margin:0}canvas{display:block;width:100%;height:100vh}</style><canvas></canvas><script type="module" src="/main.js"></script>\n')
  // the last line is for drive.mjs
  writeFileSync(join(project, 'main.js'), `${code.code}\nglobalThis.DONE = true\n`)
  execFileSync(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build'], { cwd: project, stdio: 'ignore' })
}
/** The guide makes the project itself. Each piece of code goes into the file that the guide names for it, and main.ts ends as the whole file at the end. */
async function guide() {
  const FILES: Record<string, string> = { html: 'index.html', js: 'vite.config.js', json: 'tsconfig.json' }
  let at = empty('guide')
  for (const s of of('docs/guide/start.md')) {
    if (s.lang === 'sh') at = await type('docs/guide/start.md', lines(s), at)
    else if (s.whole || FILES[s.lang]) writeFileSync(join(at, FILES[s.lang] ?? 'main.ts'), `${s.code}\n`)
  }
  ours('docs/guide/start.md', at)
  if (!existsSync(join(at, 'dist/index.html'))) throw new Error('docs/guide/start.md: the page is not in dist')
}
/** The first example as the page says, and then the others: in the same clone, with their own name. */
async function every() {
  const block = lines(of('examples/README.md')[0]), from = block.findIndex((l) => l === 'npm install'), first = await type('examples/README.md', block, empty('examples')), folder = dirname(first)
  if (from < 0) throw new Error('examples/README.md does not install an example')
  const finish = async (name: string) => {
    const dir = join(folder, name), { scripts } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { scripts: Record<string, string> }
    if (dir !== first) await type(`examples/${name}`, [...block.slice(from, -1), scripts.dev ? 'npm run dev' : 'npm start'], dir)
    ours(`examples/${name}`, dir)
    if (scripts.build) await type(`examples/${name}`, ['npm run build'], dir)
  }
  const left = [...examples]
  await Promise.all([0, 1, 2].map(async () => { for (let name; (name = left.shift()); ) await finish(name) }))
}
const done = await Promise.allSettled([readme(), guide(), every()]), wrong = done.flatMap((d) => (d.status === 'rejected' ? [String((d.reason as Error).message ?? d.reason)] : []))
await npm.close()
if (wrong.length) { console.error(wrong.join('\n\n')); process.exit(1) }
console.log('What the README, the guide and the examples say works as it is written.')
