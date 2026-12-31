/**
 * npm run release:rehearse : the whole way of a version on this computer, from `npm run release` to a person drawn out of the installed package.
 *
 * The jobs, their conditions and their commands are read from .github/workflows/release.yml, and every job gets a checkout of its own, as on GitHub.
 * npm and GitHub are played by fake.ts, which passes every other package on to the real npm. It cannot reach the real humanbuilder3d: no key of yours is read.
 * Not here: the job `check` (it is `npm run check`), the password-free login at npm and the provenance. Those two exist only on GitHub, with the repository open.
 *
 * It takes the commit you are on, writes what it saw to out/rehearsal, and needs a browser and the network. `node tools/release/rehearse.ts nobody` leaves out the browser.
 */
import { execFile, execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { promisify } from 'node:util'
import { fake, TOKEN } from './fake.ts'
import { NAME, sha512 } from './npm.ts'

const root = join(import.meta.dirname, '../..'), out = join(root, 'out/rehearsal'), box = mkdtempSync(join(tmpdir(), 'rehearsal-')), main = join(box, 'main'), began = Date.now()
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
const net = await fake({ pass: true })
writeFileSync(join(box, 'npmrc'), `//${new URL(net.address).host}/:_authToken=${TOKEN}\n`)
/** all that a command sees: neither the settings nor the keys of whoever runs this */
const ENV = { PATH: process.env.PATH!, HOME: box, npm_config_userconfig: join(box, 'npmrc'), npm_config_cache: join(box, 'cache'), npm_config_update_notifier: 'false', npm_config_fetch_retry_mintimeout: '200', npm_config_fetch_retry_maxtimeout: '500', RELEASE_WAIT_MS: '200', ...net.env }

/** what a command said, without the folders of this computer */
const clean = (text: string) => text.replaceAll(box, '~').replaceAll(root, '.').replaceAll(net.address, 'http://npm.rehearsal').replace(/\/(private\/)?var\/folders\/\S+?\/T\//g, '~/').trim()
let log = ''
const run = (cwd: string, command: string, args: string[], env: Record<string, string> = {}) => new Promise<{ ok: boolean; said: string }>((done) => execFile(command, args, { cwd, env: { ...ENV, ...env }, maxBuffer: 1 << 26 }, (error, a, b) => {
  const said = clean(a + b)
  log += `\n$ ${clean([command, ...args].join(' '))}\n${said}\n`
  done({ ok: !error, said })
}))
const must = async (...a: Parameters<typeof run>) => { const r = await run(...a); if (!r.ok) throw new Error(r.said); return r.said }
const quiet = promisify(execFile)
const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=rehearsal', '-c', 'user.email=rehearsal@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: main, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

// ---- the workflow, read from its file

interface Step { run?: string; uses?: string; id?: string; sparse?: string; env: Record<string, string> }
interface Job { name: string; needs: string[]; if?: string; outputs: Record<string, string>; steps: Step[]; calls?: string }
const pairs = (text: string, deep: number) => Object.fromEntries([...text.matchAll(new RegExp(`^ {${deep}}([\\w-]+): (.+)$`, 'gm'))].map((m) => [m[1], m[2]]))
const part = (text: string, name: string, deep: number) => text.match(new RegExp(`^ {${deep}}${name}:\\n((?: {${deep + 2}}.*\\n?|\\n)+)`, 'm'))?.[1] ?? ''
const jobs: Job[] = readFileSync(join(root, '.github/workflows/release.yml'), 'utf8').split(/^jobs:\n/m)[1].split(/^ {2}(?=\w+:\n)/m).slice(1).map((text) => {
  const own = pairs(text, 4)
  return {
    name: text.slice(0, text.indexOf(':')), needs: (own.needs ?? '').match(/\w+/g) ?? [], if: own.if, calls: own.uses, outputs: pairs(part(text, 'outputs', 4), 6),
    steps: part(text, 'steps', 4).split(/^ {6}- /m).slice(1).map((s) => { const step = ` ${' '.repeat(7)}${s}`, of = pairs(step, 8); return { run: of.run, uses: of.uses, id: of.id, sparse: pairs(part(step, 'with', 8), 10)['sparse-checkout'], env: pairs(part(step, 'env', 8), 10) } }),
  }
})
if (jobs.length < 7 || jobs.some((j) => !j.calls && !j.steps.length)) throw new Error('release.yml is written in another way now: mend tools/release/rehearse.ts')

type Seen = Record<string, { result: 'success' | 'failure' | 'skipped'; outputs: Record<string, string> }>
/** a value or a condition of GitHub, which happens to read as JavaScript */
const value = (text: string, has: Record<string, unknown>): unknown => {
  const inner = text.match(/^\$\{\{ (.*) \}\}$/)?.[1] ?? (has.condition ? text : null)
  if (inner === null) return text
  const names = { contains: (list: unknown[], one: unknown) => list.includes(one), fromJSON: JSON.parse, cancelled: () => false, github: { token: TOKEN }, inputs: {}, steps: {}, ...has }
  return new Function(...Object.keys(names), `return ${inner}`)(...Object.values(names)) ?? ''
}

/** One run of release.yml for the commit on main. It gives back how every job ended and what the run told whoever reads it. */
async function workflow({ rehearse = '', seen = {} as Seen, again = [] as string[], artifact = mkdtempSync(join(box, 'artifact-')) } = {}): Promise<{ seen: Seen; told: string; ran: string; artifact: string }> {
  const commit = git('rev-parse', 'HEAD')
  let told = ''
  log += `\n${'='.repeat(20)} a run of release.yml for ${commit.slice(0, 8)}${rehearse && ', only rehearse'}${again.length ? `, again from ${again[0]}` : ''}\n`
  for (const job of jobs) {
    if (again.length && !again.includes(job.name)) continue
    const needs = Object.fromEntries(job.needs.map((n) => [n, seen[n]])), fine = job.needs.every((n) => seen[n].result === 'success')
    const asks = job.if ?? 'true', wanted = Boolean(value(asks, { needs, condition: true })) && (asks.includes('cancelled()') || fine)
    seen[job.name] = { result: 'skipped', outputs: {} }
    if (!wanted) continue
    seen[job.name].result = 'success'
    if (job.calls) continue

    log += `\n---- ${job.name}\n`
    const start = Date.now(), dir = mkdtempSync(join(box, `${job.name}-`)), steps: Record<string, { outputs: Record<string, string> }> = {}
    for (const step of job.steps) {
      if (step.uses?.startsWith('actions/checkout')) {
        await quiet('git', ['clone', '-q', '--shared', '--no-checkout', main, dir])
        if (step.sparse) await quiet('git', ['sparse-checkout', 'set', step.sparse], { cwd: dir })
        await quiet('git', ['checkout', '-q', commit], { cwd: dir })
      }
      if (step.uses?.startsWith('actions/upload-artifact')) cpSync(join(dir, 'out/package'), artifact, { recursive: true })
      if (step.uses?.startsWith('actions/download-artifact')) cpSync(artifact, join(dir, 'out/package'), { recursive: true })
      if (!step.run) continue
      // the same packages as here, by the same package-lock.json
      if (step.run === 'npm ci') { writeFileSync(join(dir, '.git/info/exclude'), 'node_modules\n'); symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules')); continue }
      const files = { GITHUB_OUTPUT: `${dir}.output`, GITHUB_STEP_SUMMARY: `${dir}.summary` }
      for (const f of Object.values(files)) writeFileSync(f, '')
      const env = Object.fromEntries(Object.entries(step.env).map(([k, v]) => [k, String(value(v, { needs, steps, inputs: { rehearse } }))]))
      const { ok } = await run(dir, 'sh', ['-c', step.run], { GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: rehearse ? 'workflow_dispatch' : 'push', GITHUB_SHA: commit, ...files, ...env })
      told += readFileSync(files.GITHUB_STEP_SUMMARY, 'utf8')
      steps[step.id ?? ''] = { outputs: Object.fromEntries(readFileSync(files.GITHUB_OUTPUT, 'utf8').split('\n').filter(Boolean).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) }
      if (!ok) { seen[job.name].result = 'failure'; break }
    }
    seen[job.name].outputs = Object.fromEntries(Object.entries(job.outputs).map(([k, v]) => [k, String(value(v.replace(/steps\.(\w+)\.outputs/, 'steps.$1?.outputs'), { needs, steps }))]))
    rmSync(dir, { recursive: true, force: true })
    log += `(${job.name} took ${((Date.now() - start) / 1000).toFixed(1)} s)\n`
  }
  return { seen, artifact, told: clean(told), ran: jobs.filter((j) => seen[j.name]?.result !== 'skipped').map((j) => (seen[j.name].result === 'failure' ? `${j.name} (failed)` : j.name)).join(', ') }
}

// ---- what is played, and what has to come of it

const scenes: { title: string; should: string; saw: string; ok: boolean }[] = []
function scene(title: string, should: string, saw: string, ok: boolean) {
  scenes.push({ title, should, saw, ok })
  console.log(`${ok ? 'ok  ' : 'NOT '} ${title}\n       ${saw}`)
}
const push = (message: string) => { git('add', '-A'); git('commit', '-q', '-m', message); return git('rev-parse', 'HEAD') }
const release = async (how: string) => { await must(main, 'npm', ['run', 'release', '--', how]); return push(`chore(release): ${JSON.parse(readFileSync(join(main, 'package.json'), 'utf8')).version}`) }
const mine = () => net.packages.get(NAME), count = () => net.published().length
const whole = (version: string, commit: string) => {
  const r = net.releases.find((r) => r.tag_name === `v${version}`), file = r?.assets.find((a) => a.name.endsWith('.tgz'))
  return net.refs.get(`tags/v${version}`) === commit && r?.draft === false && r.assets.length === 2 && file !== undefined && sha512(file.bytes) === mine()?.versions[version].dist.integrity
}

async function play() {
  execFileSync('git', ['clone', '-q', '--no-hardlinks', root, main], { stdio: 'ignore' })
  git('checkout', '-q', '-B', 'main', execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim())

  // on the side, because it takes a while and writes nothing that the others read
  const apart = workflow({ rehearse: 'true' })
  let r = await workflow()
  scene('A push that asks for nothing', 'Only the first job runs, green.', `Jobs: ${r.ran}.`, r.ran === 'plan')

  const first = await release('0.1.0')
  net.state.private = true
  r = await workflow()
  scene('0.1.0 while the repository is private', 'Only the first job runs, green.', `Jobs: ${r.ran}.`, r.ran === 'plan')
  net.state.private = false

  r = await workflow()
  const tgz = join(r.artifact, r.seen.pack.outputs.file)
  scene('0.1.0, and npm does not know the package', 'It tests and packs, stops before npm, and says what to do.', `Jobs: ${r.ran}. ${count()} published.`, r.ran === 'plan, check, pack, next' && !count() && r.told.includes('npm publish'))
  writeFileSync(join(out, 'first-version.md'), `${r.told}\n`)

  await must(r.artifact, 'npm', ['publish', `./${r.seen.pack.outputs.file}`, '--access', 'public', '--tag', 'latest'])
  r = await workflow()
  scene('A person has published 0.1.0 by hand', 'The next run tags the commit, makes the release and installs by name.', `Jobs: ${r.ran}. v0.1.0 on ${net.refs.get('tags/v0.1.0')?.slice(0, 8)}.`, r.ran === 'plan, announce, installed' && whole('0.1.0', first) && sha512(readFileSync(tgz)) === mine()?.versions['0.1.0'].dist.integrity)

  r = await workflow()
  scene('The same run once more', 'Nothing is published again.', `Jobs: ${r.ran}. ${count()} published in all.`, r.ran === 'plan' && count() === 1)

  writeFileSync(join(main, 'src/index.ts'), `${readFileSync(join(main, 'src/index.ts'), 'utf8')}\n// rehearsal\n`)
  push('feat(hair): a cut for the rehearsal')
  const second = await release('minor')
  Object.assign(net.state.fault, { hangUp: true, github: 'POST /git/refs' })
  r = await workflow()
  scene('0.2.0: npm hangs up with the package in hand, then GitHub fails before the tag', 'npm has it once, and the run is red.', `Jobs: ${r.ran}. ${count() - 1} published, ${net.refs.has('tags/v0.2.0') ? 'a' : 'no'} tag.`, r.ran === 'plan, check, pack, publish, announce (failed)' && count() === 2 && !net.refs.has('tags/v0.2.0'))
  const fell = { seen: structuredClone(r.seen), artifact: r.artifact }

  writeFileSync(join(main, 'README.md'), `${readFileSync(join(main, 'README.md'), 'utf8')}\n`)
  push('docs: main goes on')
  r = await workflow()
  scene('Another push comes before anybody looks', 'It finishes 0.2.0 on the commit it was made from, and publishes nothing.', `Jobs: ${r.ran}. v0.2.0 on ${net.refs.get('tags/v0.2.0')?.slice(0, 8)}, main on ${git('rev-parse', '--short=8', 'HEAD')}.`, r.ran === 'plan, announce, installed' && whole('0.2.0', second) && count() === 2)

  r = await workflow({ ...fell, again: ['publish', 'announce', 'installed'] })
  scene('"Re-run failed jobs" on the run that fell', 'Everything is there already. Nothing is sent.', `Ended: ${['publish', 'announce', 'installed'].map((j) => r.seen[j].result).join(', ')}. ${count()} published in all.`, r.seen.installed.result === 'success' && count() === 2)

  const early = await release('0.3.0-beta.1'), person = drawing ? settle() : undefined
  r = await workflow()
  scene('0.3.0-beta.1', 'It goes to next, and latest stays.', Object.entries(mine()!['dist-tags']).map(([k, v]) => `${k} is ${v}`).join(', ') + '.', whole('0.3.0-beta.1', early) && mine()!['dist-tags'].latest === '0.2.0' && mine()!['dist-tags'].next === '0.3.0-beta.1' && net.releases.at(-1)!.prerelease)

  await person
  net.state.fault.down = true
  r = await workflow()
  scene('npm does not answer', 'The run is red. Silence is not taken for "not there".', `Jobs: ${r.ran}.`, r.ran === 'plan (failed)')
  net.state.fault = {}

  r = await apart
  scene('"Only rehearse", started by hand for 0.0.0', 'It tests and packs. Nothing is published.', `Jobs: ${r.ran}. ${count()} published in all, by the others.`, r.ran === 'plan, check, pack, next' && count() === 3)
  writeFileSync(join(out, 'CHANGELOG.md'), readFileSync(join(main, 'CHANGELOG.md')))
}

const drawing = process.argv[2] !== 'nobody', empty = join(box, 'person'), command = readFileSync(join(root, 'docs/install.md'), 'utf8').match(/^npm install .*$/m)![0]
/** an empty project with the package, installed by its name as docs/install.md says */
async function settle() {
  mkdirSync(empty)
  await must(empty, 'sh', ['-c', `npm init -y && ${command} --no-audit --no-fund`])
}
/** the page of examples/html in that project */
async function draw() {
  const dir = empty
  const { version } = JSON.parse(readFileSync(join(dir, `node_modules/${NAME}/package.json`), 'utf8')) as { version: string }
  writeFileSync(join(dir, 'index.html'), readFileSync(join(root, 'examples/html/index.html'), 'utf8').replace("ana.do('walk'", "globalThis.ana = ana\n      ana.do('walk'"))
  const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' }
  const server = createServer((q, a) => { const f = join(dir, q.url === '/' ? 'index.html' : new URL(q.url!, 'http://x').pathname); if (existsSync(f)) a.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f)); else a.writeHead(404).end() })
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  const { chromium } = await import('playwright'), browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal'] }), said: string[] = []
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 2 })
    page.on('pageerror', (e) => said.push(e.message))
    page.on('response', (a) => { if (a.status() >= 400 && !a.url().endsWith('favicon.ico')) said.push(`${a.status()} ${new URL(a.url()).pathname}`) })
    await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/`)
    await page.waitForFunction(() => 'ana' in globalThis, null, { timeout: 60_000 })
    await page.waitForTimeout(3500)
    await page.screenshot({ path: join(out, 'person.png') })
    scene(`\`${command}\` in an empty project, and a page that draws`, 'The stable version comes, and somebody stands there.', `${NAME} ${version}, a person in out/rehearsal/person.png, ${said.length ? said.join('; ') : 'no error in the page'}.`, version === '0.2.0' && !said.length)

    // the sheet for whoever reads the pull request
    const cell = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/`([^`]+)`/g, '<code>$1</code>')
    await page.setViewportSize({ width: 1180, height: 700 })
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:36px 40px;font:16px/1.45 -apple-system,system-ui,sans-serif;color:#1d1c1a;background:#f7f6f3}h1{font-size:26px;margin:0 0 4px}p{margin:0 0 22px;color:#66625b}.all{display:grid;grid-template-columns:1fr 300px;gap:36px;align-items:start}ol{margin:0;padding:0;list-style:none}li{padding:10px 0 10px 34px;border-top:1px solid #dedbd5;position:relative}li::before{content:'✓';position:absolute;left:4px;color:#2f7d4f;font-weight:700}li.no::before{content:'✗';color:#b3261e}b{display:block}span{color:#66625b}code{font:14px ui-monospace,Menlo,monospace}img{width:300px;height:470px;object-fit:cover;border-radius:10px}</style><h1>Rehearsal of a release</h1><p>Commit ${commit}. npm and GitHub are played by a small server on the same computer.</p><div class="all"><ol>${scenes.map((s) => `<li${s.ok ? '' : ' class="no"'}><b>${cell(s.title)}</b><span>${cell(s.saw)}</span></li>`).join('')}</ol><img src="data:image/png;base64,${readFileSync(join(out, 'person.png')).toString('base64')}"></div>`)
    await page.screenshot({ path: join(out, 'rehearsal.png'), fullPage: true })
  } finally {
    await browser.close()
    server.close()
  }
}

const commit = execFileSync('git', ['rev-parse', '--short=8', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
if (execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' })) console.log(`What is not committed is not rehearsed: this takes ${commit}.`)
try {
  await play()
  if (drawing) await draw()
} catch (error) {
  scene('The rehearsal itself', 'It comes to its end.', clean(error instanceof Error ? error.stack ?? error.message : String(error)), false)
} finally {
  const good = scenes.every((s) => s.ok), versions = `Node ${process.version}, npm ${execFileSync('npm', ['--version'], { encoding: 'utf8' }).trim()}, ${process.platform} ${process.arch}`
  writeFileSync(join(out, 'log.txt'), log)
  writeFileSync(join(out, 'rehearsal.md'), `# Rehearsal of a release: ${good ? 'all as it should be' : 'not as it should be'}

Commit ${commit}. ${versions}. ${((Date.now() - began) / 1000).toFixed(0)} s. Again: \`npm run release:rehearse\`.

| What happens | What should come of it | What came | |
| --- | --- | --- | --- |
${scenes.map((s) => `| ${s.title} | ${s.should} | ${s.saw.replace(/\n/g, ' ')} | ${s.ok ? 'yes' : '**no**'} |`).join('\n')}

Played, not real: npm, GitHub with its tag and release, and \`npm ci\`, which takes the packages of this checkout.
Left out: the job \`check\`, the login at npm without a password and the provenance.
Real: the scripts, the commands and conditions of release.yml, the npm program, the package and the browser.

The commits of the rehearsal lie in a copy that is gone. Every command and its answer: log.txt.
`)
  await net.close()
  rmSync(box, { recursive: true, force: true })
  console.log(`\n${good ? 'All as it should be' : 'NOT as it should be'}: out/rehearsal/rehearsal.md`)
  process.exitCode = good ? 0 : 1
}
