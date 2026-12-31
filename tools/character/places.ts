/**
 * Whether the same character is the same person in three places: the demo page, a program of somebody else made from the package, and that program again after the character was saved to a file and opened.
 * node tools/character/places.ts make <folder outside the repository> : builds the site and the package, and installs the package in a copy of examples/vite.
 * node tools/character/places.ts look <the same folder> [names]       : opens them in a browser, compares record, mesh, hair and clothes to the last number, and writes the pictures and found.json. Without names it takes the four who try the format, and the eight of the cast by theirs or as `cast`.
 */
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { serve } from '../../site/serve.ts'
import { cast as members } from '../../src/character/cast/index.ts'
import { createCharacter, fromLink, toLink, writeCharacter, type Character } from '../../src/index.ts'

const [what, folder, ...names] = process.argv.slice(2), root = join(import.meta.dirname, '../..'), to = resolve(folder), app = join(to, 'app'), run = (cwd: string, command: string, ...args: string[]) => execFileSync(command, args, { cwd, stdio: ['ignore', 'ignore', 'inherit'] })
if (`${to}/`.startsWith(`${root}/`)) throw new Error('The folder must lie outside the repository, or its node_modules would help.')

const MAIN = `import { createStudio, fromLink, People, readCharacter, writeCharacter } from 'humanbuilder3d/three'
import { cast } from 'humanbuilder3d/cast'

const asked = new URLSearchParams(location.search), file = asked.get('file'), member = cast.find(({ id }) => id === asked.get('cast'))
// somebody of the cast, the file of a visitor, or the link of a friend
const character = member ? member.character : file ? readCharacter(await (await fetch(file)).text()) : fromLink(location.search)
const studio = await createStudio(document.querySelector('canvas')!)
const people = await People.create({ renderer: studio.renderer, camera: studio.camera })
studio.scene.add(people.object)
// a face from near stands still
const human = await people.add(asked.has('near') ? { ...character, move: undefined } : character)
await human.ready
let now = 0
const pass = (seconds: number) => { for (let i = 0; i < seconds * 60; i++) people.update((now += 1000 / 60)) }
const { height } = human.person
if (asked.has('near')) {
  studio.look([0, height - 0.135, -0.03], 0.4, 35)
  // from near a face shows its mood; a worker makes the mouth meanwhile, by its own clock
  for (let i = 0; i < 6; i++) { pass(0.5); await new Promise((ok) => setTimeout(ok, 500)) }
} else {
  // one moment for every picture, two and a half seconds after they came
  pass(2.5)
  const [x, , z] = human.at
  studio.look([x, height * 0.535, z], height * 1.24, 35)
}
Object.assign(window, { HUMAN: human, LOOK: studio.look, FILE: writeCharacter(human.character), PERSON: true })
`
if (what === 'make') {
  mkdirSync(join(to, 'shots'), { recursive: true })
  run(root, process.execPath, 'tools/library/build.ts', join(to, 'package'))
  run(root, 'node_modules/.bin/vite', 'build', '--outDir', join(to, 'site'), '--emptyOutDir')
  cpSync(join(root, 'examples/vite'), app, { recursive: true, filter: (f) => !/node_modules|dist$/.test(f) })
  writeFileSync(join(app, 'main.ts'), MAIN)
  const pack = JSON.parse(readFileSync(join(app, 'package.json'), 'utf8')) as { dependencies: Record<string, string> }
  run(join(to, 'package'), 'npm', 'pack', '--pack-destination', to)
  pack.dependencies.humanbuilder3d = `file:${to}/humanbuilder3d-${(JSON.parse(readFileSync(join(to, 'package/package.json'), 'utf8')) as { version: string }).version}.tgz`
  writeFileSync(join(app, 'package.json'), JSON.stringify(pack, null, 2))
  run(app, 'npm', 'install', '--no-audit', '--no-fund', '--prefer-offline')
  run(app, 'npm', 'run', 'build')
}

/** The same picture of a face in every place, however tall somebody is and however they hold themselves: it goes by their eyes. */
const AIM = `((object, look) => {
  const eyes = []
  object.updateWorldMatrix(true, true)
  object.traverse((o) => { if (o.name.startsWith('eye')) eyes.push(o.matrixWorld.elements) })
  const [x, y, z] = [12, 13, 14].map((k) => eyes.reduce((sum, m) => sum + m[k], 0) / eyes.length)
  look([x, y - 0.03, z - 0.08], 0.42, 35)
})`

/** Every array that is drawn, with a fingerprint, and the points of those that go on moving with breath, face and eyes. The page and the package name their objects differently, so the parts are told apart by what they hold. */
interface Drawn { name: string; count: number; print: string; points: number[] }
const MESHES = `(async (object) => {
  const said = [], print = async (a) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(a.buffer, a.byteOffset, a.byteLength).slice()))].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('')
  const parts = []
  object.traverse((o) => { if (o.geometry) parts.push(o) })
  for (const { geometry } of parts) for (const name of ['rest', 'position', 'uv', 'skinIndex', 'skinWeight', 'root', 'tone']) {
    const a = geometry.attributes[name]
    // cloth is worked out again in every picture, from its shape at rest
    if (a?.array && !(name === 'position' && geometry.attributes.rest)) said.push({ name, count: a.count, print: await print(a.array), points: name === 'position' ? [...a.array] : [] })
  }
  return said
})`
/** What is the same to the last number, how far apart in millimeters the points of the rest are at most, and what only one of them has: the lashes have fewer points in somebody far away. */
function compared(one: Drawn[], other: Drawn[]) {
  const left = [...other], open: Drawn[] = [], alone: string[] = []
  let same = 0, apart = 0
  for (const part of one) { const at = left.findIndex((p) => p.name === part.name && p.print === part.print); if (at < 0) open.push(part); else { left.splice(at, 1); same++ } }
  for (const part of open) {
    const far = left.filter((p) => p.name === part.name && p.count === part.count && p.points.length === part.points.length && p.points.length).map((p) => ({ p, by: p.points.reduce((most, v, i) => Math.max(most, Math.abs(v - part.points[i])), 0) })).sort((a, b) => a.by - b.by)[0]
    if (!far) { alone.push(`${part.name} ${part.count}`); continue }
    left.splice(left.indexOf(far.p), 1)
    apart = Math.max(apart, far.by)
  }
  return { same, moving: open.length - alone.length, 'farthest, mm': Math.round(apart * 1e5) / 100, 'only here': alone, 'only there': left.map((p) => `${p.name} ${p.count}`) }
}

if (what === 'look') {
  const site = await serve(join(to, 'site')), other = await serve(join(app, 'dist'))
  const problems: string[] = []
  /** A new visitor each time, in a browser of their own: about fifteen pages into one, closed ones included, Chromium stops giving out graphics devices, and without a graphics card at the third. */
  const visit = async <T>(address: string, at: (page: Page) => Promise<T>): Promise<T> => {
    const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
    try {
      return await at(await open(browser, address))
    } finally {
      await browser.close()
    }
  }
  const open = async (browser: Browser, address: string): Promise<Page> => {
    const page = await (await browser.newContext({ viewport: { width: 600, height: 900 }, deviceScaleFactor: 2 })).newPage()
    page.on('pageerror', (e) => problems.push(`${address.slice(0, 60)}: ${e.message}`))
    page.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && problems.push(`${address.slice(0, 60)}: ${m.text()}`))
    // the example has no icon of its own
    page.on('response', (r) => r.status() >= 400 && !r.url().endsWith('/favicon.ico') && problems.push(`${r.status()} ${r.url()}`))
    await page.goto(address)
    await page.waitForFunction('window.PERSON', undefined, { timeout: 120_000 }).catch(async (e: Error) => {
      await page.screenshot({ path: join(to, 'stopped.png'), timeout: 20_000 }).catch(() => {})
      const said = await Promise.race([page.evaluate('document.body.innerText'), new Promise((ok) => setTimeout(ok, 5000, 'the page does not answer'))])
      throw new Error(`nobody came to ${address}\nthe page says: ${String(said)}\nproblems: ${problems.join('\n') || 'none'}`, { cause: e })
    })
    await page.waitForTimeout(2500)
    return page
  }
  const marta = fromLink(readFileSync(join(root, 'src/character/samples/character-1.txt'), 'utf8')), { move, ...stands } = marta
  const format: Record<string, Character> = {
    marta, stands,
    chosen: createCharacter({ name: 'Otávio <b>', person: { seed: 41, sex: 'male', age: 67, height: 1.84, weight: 96, hair: { style: 'sidepart', beard: 'full', color: 'gray', loss: 'temples' } }, clothes: { top: { color: '#7a2e2e' }, bottom: { color: '#c4b69e' }, shoes: { color: '#f2efe8' } }, mood: { name: 'smile', strength: 0.8 } }),
    drawn: createCharacter({ person: { seed: 4 } }),
  }
  const eight = Object.fromEntries(members.map(({ id, character }) => [id, character])), all = { ...format, ...eight }, chosen = names.length ? names.flatMap((name) => (name === 'cast' ? Object.keys(eight) : name)) : Object.keys(format)
  for (const name of chosen) if (!all[name]) throw new Error(`There is no "${name}". There are ${Object.keys(all).join(', ')}, and cast.`)
  const found: Record<string, unknown> = {}
  for (const name of chosen) {
    const character = all[name], link = toLink(character), shot = (place: string) => ({ path: join(to, 'shots', `${name}-${place}.png`) })
    const demo = `${site.base}/demo?${link}&view=person&ui=0&t=2.5`, box = `${other.base}/?${name in eight ? `cast=${name}` : link}`, again = `${other.base}/?file=/${name}.json`
    const page = await visit(demo, async (p) => {
      await p.screenshot(shot('page'))
      return { record: JSON.stringify(await p.evaluate('PERSONVIEW.person')), drawn: (await p.evaluate(`${MESHES}(PERSONVIEW.figure.object)`)) as Drawn[], title: await p.title(), label: await p.evaluate("document.querySelector('canvas').getAttribute('aria-label')") }
    })
    const program = (place: string) => async (p: Page) => {
      await p.screenshot(shot(place))
      return { record: JSON.stringify(await p.evaluate('HUMAN.person')), drawn: (await p.evaluate(`${MESHES}(HUMAN.object)`)) as Drawn[], file: String(await p.evaluate('FILE')) }
    }
    const inside = await visit(box, program('package'))
    writeFileSync(join(app, 'dist', `${name}.json`), inside.file)
    const opened = await visit(again, program('reopened'))
    found[name] = {
      link, letters: link.length, title: page.title, label: page.label,
      'record: page and package': page.record === inside.record, 'record: package and reopened': inside.record === opened.record, 'file as it went in': inside.file === writeCharacter(character), 'file after reopening': inside.file === opened.file,
      'mesh: page and package': compared(page.drawn, inside.drawn), 'mesh: package and reopened': compared(inside.drawn, opened.drawn),
    }
    // `stands` is marta without her walk
    if (name === 'marta') continue
    const still = `${site.base}/demo?${toLink({ ...character, move: undefined })}&view=person&ui=0&t=2.5&focus=head`
    for (const [place, address, object, look] of [['page', still, 'PERSONVIEW.figure.object', 'PERSONVIEW.stage.look'], ['package', `${box}&near`, 'HUMAN.object', 'LOOK'], ['reopened', `${again}&near`, 'HUMAN.object', 'LOOK']]) await visit(address, async (p) => {
      await p.evaluate(`${AIM}(${object}, (...a) => ${look}(...a))`)
      await p.waitForTimeout(500)
      await p.screenshot(shot(`near-${place}`))
    })
  }
  site.close()
  other.close()
  writeFileSync(join(to, 'found.json'), JSON.stringify({ commit: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), problems, ...found }, null, 2))
  console.log(readFileSync(join(to, 'found.json'), 'utf8'))
}
