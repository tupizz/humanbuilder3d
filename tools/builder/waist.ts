/** node tools/builder/waist.ts compares the bodies received by the two real renderers, before animation and without clothing. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { readSkin } from '../../src/body/skin.ts'
import { section } from '../../src/body/tape.ts'
import { changePerson, createCharacter, personOf, weigh, weightLimits } from '../../src/index.ts'
import { targets } from '../../src/person/targets.ts'

const skin = await readSkin(readFileSync('src/body/data/person-2.bin'))
const original = createCharacter({ person: { seed: 808, sex: 1, height: 2.08, fat: 0.42, muscle: 24 } })
const person = personOf(original), limits = weightLimits(person)
assert.throws(() => changePerson(person, { weight: 70 }), RangeError)
const entry = (kg: number) => {
  if (kg === Math.round(weigh(person))) return original
  let height = person.height
  while (weightLimits({ ...person, height })[0] > kg) height = Math.round(height * 100 - 1) / 100
  return createCharacter({ person: changePerson({ ...person, height }, { weight: kg }) })
}

const server = await createServer({ server: { port: 0, host: '127.0.0.1', watch: null, hmr: false }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
const page = await browser.newPage({ viewport: { width: 1080, height: 1060 } })
page.setDefaultTimeout(180_000)
mkdirSync('out/pr', { recursive: true })
try {
  await page.route('**/comparison.html', (route) => route.fulfill({ contentType: 'text/html', body: `
    <meta charset="utf-8"><link rel="icon" href="data:,">
    <style>
      body{margin:0;display:grid;grid-template-columns:1fr 1fr;font:600 18px system-ui;background:#faf9f6;color:#232320}
      h1{font:inherit;height:60px;margin:0;text-align:center;line-height:60px}
      main{height:1000px}canvas{display:block;width:100%}section{background:#2b2826;color:white;text-align:center}
      section h2{margin:0;font:inherit;line-height:56px}
    </style>
    <h1>createBuilder</h1><h1>people.add</h1>
    <main></main><section><h2></h2><canvas></canvas></section>` }))
  await page.goto(new URL('comparison.html', server.resolvedUrls!.local[0]).href)
  await page.evaluate(`(async () => {
    const {createBuilder} = await import('/src/builder/index.ts')
    const {createStudio, People} = await import('/src/three/index.ts')
    const character = ${JSON.stringify(original)}
    const canvas = document.querySelector('canvas')
    const editor = createBuilder(document.querySelector('main'), {character, onReady(room) { window.left = room }})
    const output = document.querySelector('main > div').shadowRoot.querySelector('canvas')
    canvas.style.height = output.clientHeight + 'px'
    document.querySelector('h2').textContent = '208 cm, 179 kg'
    const room = await createStudio(canvas)
    const team = await People.create({renderer:room.renderer, camera:room.camera})
    room.scene.add(team.object)
    const human = await team.add(character)
    const h = human.shown.height
    room.look([0,h*0.535,0], h*1.24, 35)
    room.onFrame(ms=>team.update(ms))
    Object.assign(window,{editor,right:room,team})
  })()`)
  const preview = page.locator('main canvas')
  await page.waitForFunction('window.left && window.right')
  // The body retains all its vertices. Rendering omits triangles under fabric, so take the complete index from the very same skin data.
  const measure = async (side: 'left' | 'right', kg: number) => {
    const positions = await page.evaluate(`(() => {
      let body
      ${side}.scene.traverse(node => {
        if (node.isSkinnedMesh && node.geometry.hasAttribute('liveOffset') && Array.isArray(node.material)) body = node
      })
      return Array.from(body.geometry.getAttribute('position').array.slice(0, ${skin.count * 3}))
    })()`) as number[]
    assert.equal(positions.length, skin.count * 3)
    const height = targets(personOf(entry(kg))).heights.waist
    const outline = section(Float32Array.from(positions), skin.indices, [0, height, 0], [0, 1, 0])
    assert.ok(outline.girth > 0.5)
    return { height, ...outline }
  }
  const direct = await measure('right', 179)
  await page.screenshot({ path: 'out/pr/comparison.png' })
  await page.evaluate('team.dispose(); right.dispose()')
  const cases = []
  for (const kg of [179, 110, 80, 70]) {
    const character = entry(kg)
    if (kg !== 179) assert.equal(await page.evaluate(`editor.open(${JSON.stringify(character)})`), true)
    await page.locator('main canvas[aria-busy=false]').waitFor()
    const waist = await measure('left', kg)
    const mass = weigh(personOf(character))
    console.log({ mass, height: character.person.height, waist, ...(kg === 179 && { direct }) })
    await preview.screenshot({ path: `out/pr/weight-${kg}.png` })
    cases.push({ mass, height: character.person.height, waist })
    if (kg === 179) assert.deepEqual(waist, direct)
  }
  await page.evaluate('editor.dispose()')
  const report = { command: 'node tools/builder/waist.ts', commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    chromium: browser.version(), units: 'metres and kilograms', method: 'Horizontal section of each body mesh at waist height, in bind pose. Full skin triangle index, no garments.', original, limits, direct, cases }
  writeFileSync('out/pr/waist.json', JSON.stringify(report, null, 2) + '\n')
} finally {
  await browser.close()
  await server.close()
}
