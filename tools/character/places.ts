/**
 * Whether the same character is the same person in three places: the demo page, a program of somebody else made from the package, and that program again after the character was saved to a file and opened.
 * node tools/character/places.ts make <folder outside the repository> : builds the site and the package, and installs the package in a copy of examples/vite.
 * node tools/character/places.ts look <the same folder>               : opens them in a browser, compares record, mesh, hair and clothes to the last number, and writes the pictures and found.json.
 */
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium, type Page } from 'playwright'
import { serve } from '../../site/serve.ts'
import { createCharacter, fromLink, toLink, writeCharacter, type Character } from '../../src/index.ts'

const [what, folder] = process.argv.slice(2), root = join(import.meta.dirname, '../..'), to = resolve(folder), app = join(to, 'app'), run = (cwd: string, command: string, ...args: string[]) => execFileSync(command, args, { cwd, stdio: ['ignore', 'ignore', 'inherit'] })
if (`${to}/`.startsWith(`${root}/`)) throw new Error('The folder must lie outside the repository, or its node_modules would help.')

const MAIN = `import { createStudio, fromLink, People, readCharacter, writeCharacter } from 'humanbuilder3d/three'

const asked = new URLSearchParams(location.search), file = asked.get('file')
// the file of a visitor, or the link of a friend
const character = file ? readCharacter(await (await fetch(file)).text()) : fromLink(location.search)
const studio = await createStudio(document.querySelector('canvas')!)
const people = await People.create({ renderer: studio.renderer, camera: studio.camera })
studio.scene.add(people.object)
const human = await people.add(character)
await human.ready
// one moment for every picture, two seconds after they came
for (let i = 0; i <= 120; i++) people.update((i * 1000) / 60)
const { height } = human.person, [x, , z] = human.at
studio.look([x, height * 0.535, z], height * 1.24, 35)
Object.assign(window, { HUMAN: human, FILE: writeCharacter(human.character), PERSON: true })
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

/** Every number of what is drawn at rest, and every color of the clothes. The page and the package name their objects differently, so the parts are told apart by what they hold. */
const MESHES = `(async (object) => {
  const said = [], hash = async (a) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(a.buffer, a.byteOffset, a.byteLength).slice()))].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('')
  const parts = []
  object.traverse((o) => { if (o.geometry) parts.push(o) })
  // what is worked out in every picture, such as folds and shadow, is not of the person
  for (const { geometry } of parts) for (const name of ['rest', 'position', 'uv', 'skinIndex', 'skinWeight', 'root', 'tone']) {
    const a = geometry.attributes[name]
    if (a?.array && !(name === 'position' && geometry.attributes.rest)) said.push(name + ' ' + a.count + ' ' + (await hash(a.array)))
  }
  return said.sort()
})`

if (what === 'look') {
  const site = await serve(join(to, 'site')), other = await serve(join(app, 'dist'))
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] }), problems: string[] = []
  const open = async (address: string): Promise<Page> => {
    // a new visitor each time: nothing is kept from the place before
    const page = await (await browser.newContext({ viewport: { width: 600, height: 900 }, deviceScaleFactor: 2 })).newPage()
    page.on('pageerror', (e) => problems.push(`${address.slice(0, 60)}: ${e.message}`))
    page.on('console', (m) => m.type() === 'error' && problems.push(`${address.slice(0, 60)}: ${m.text()}`))
    await page.goto(address)
    await page.waitForFunction('window.PERSON', undefined, { timeout: 120_000 })
    await page.waitForTimeout(2500)
    return page
  }
  const marta = fromLink(readFileSync(join(root, 'src/character/samples/character-1.txt'), 'utf8')), { move, ...stands } = marta
  const cast: Record<string, Character> = {
    marta, stands,
    chosen: createCharacter({ name: 'Otávio <b>', person: { seed: 41, sex: 'male', age: 67, height: 1.84, weight: 96, hair: { style: 'sidepart', beard: 'full', color: 'gray', loss: 'temples' } }, clothes: { top: { color: '#7a2e2e' }, bottom: { color: '#c4b69e' }, shoes: { color: '#f2efe8' } }, mood: { name: 'smile', strength: 0.8 } }),
    drawn: createCharacter({ person: { seed: 4 } }),
  }
  const found: Record<string, unknown> = {}
  for (const [name, character] of Object.entries(cast)) {
    const link = toLink(character), shot = (place: string) => ({ path: join(to, 'shots', `${name}-${place}.png`) })
    const page = await open(`${site.base}/demo?${link}&view=person&ui=0&t=2`), record = JSON.stringify(await page.evaluate('PERSONVIEW.person')), drawn = await page.evaluate(`${MESHES}(PERSONVIEW.figure.object)`)
    await page.screenshot(shot('page'))
    const box = await open(`${other.base}/?${link}`), inside = JSON.stringify(await box.evaluate('HUMAN.person')), same = await box.evaluate(`${MESHES}(HUMAN.object)`), file = String(await box.evaluate('FILE'))
    await box.screenshot(shot('package'))
    writeFileSync(join(app, 'dist', `${name}.json`), file)
    const again = await open(`${other.base}/?file=/${name}.json`), opened = JSON.stringify(await again.evaluate('HUMAN.person')), reopened = await again.evaluate(`${MESHES}(HUMAN.object)`)
    await again.screenshot(shot('reopened'))
    const [a, b, c] = [drawn, same, reopened].map((m) => JSON.stringify(m))
    found[name] = {
      link, letters: link.length, title: await page.title(), label: await page.evaluate("document.querySelector('canvas').getAttribute('aria-label')"),
      'record: page and package': record === inside, 'record: package and reopened': inside === opened, 'file as it went in': file === writeCharacter(character), 'file after reopening': file === (await again.evaluate('FILE')),
      'arrays compared': (drawn as string[]).length, 'arrays: page and package': a === b, 'arrays: package and reopened': b === c, ...(a !== b && { drawn, same }), ...(b !== c && { same, reopened }),
    }
    for (const p of [page, box, again]) await p.context().close()
  }
  await browser.close()
  site.close()
  other.close()
  writeFileSync(join(to, 'found.json'), JSON.stringify({ commit: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), problems, ...found }, null, 2))
  console.log(readFileSync(join(to, 'found.json'), 'utf8'))
}
