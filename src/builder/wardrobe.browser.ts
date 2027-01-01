/** node src/builder/wardrobe.browser.ts. Exercise the real editor, workers and WebGL renderer on a phone-sized page. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import test from 'node:test'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import type { Object3D } from 'three/webgpu'
import type { CharacterClothes, Human } from '../three/index.ts'

const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const dir = 'out/wardrobe'
mkdirSync(dir, { recursive: true })
const server = await createServer({ optimizeDeps: { entries: ['src/builder/index.ts'] }, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal'] })
try {
  const viewport = { width: 390, height: 844 }
  const page = await browser.newPage({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(150_000)
  const errors: string[] = []
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message) })
  await page.route('**/wardrobe.html', route => route.fulfill({ contentType: 'text/html', body:
    '<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;height:100dvh}</style><body></body>' }))
  await page.goto(server.resolvedUrls!.local[0] + 'wardrobe.html')
  await page.evaluate(async () => {
    const load = (path: string) => import(path)
    const { createBuilder }: typeof import('./index.ts') = await load('/src/builder/index.ts')
    const { clothesOf, createCharacter, People, personOf }: typeof import('../three/index.ts') = await load('/src/three/index.ts')
    const compiled = new WeakSet<Object3D>(), requests: AbortSignal[] = []
    let human: Human, people: InstanceType<typeof People>, programs = 0, before = 0, piece = '', pictures = 0, gaps = 0
    const results: { piece: string; programs: number; prepared: boolean }[] = []
    const gl = WebGL2RenderingContext.prototype, create = gl.createProgram
    gl.createProgram = function () { programs++; return create.call(this) }
    const { prepare, hold } = People.prototype
    People.prototype.prepare = function (who, options) {
      if (options?.sooner && options.signal) requests.push(options.signal)
      return prepare.call(this, who, options)
    }
    People.prototype.hold = function (who) {
      people = this
      human = who
      return hold.call(this, who)
    }
    const editor = createBuilder(document.body, {
      forceWebGL: true, initialPart: 'clothes',
      character: createCharacter({ person: { seed: 7 }, clothes: { top: { color: '#5278ab', pattern: 'stripes' } } }),
      onReady({ renderer, camera }) {
        const compile = renderer.compileAsync.bind(renderer), render = renderer.render.bind(renderer), part = renderer.renderObject.bind(renderer)
        let garments = 0
        renderer.renderObject = (...args) => {
          if (args[2] === camera && args[3].hasAttribute('cut')) garments++
          part(...args)
        }
        const draw: typeof renderer.render = (...args) => {
          const count = garments
          render(...args)
          if (args[1] === camera) {
            pictures++
            if (count === garments || human.object.children.length !== 1) gaps++
          }
        }
        renderer.compileAsync = async (...args) => {
          const key = piece
          if (key) performance.mark(key + ':compile')
          await compile(...args)
          if (key) performance.mark(key + ':compiled')
          compiled.add(args[0])
        }
        renderer.render = (...args) => {
          if (!piece || !human || human.object.children[0] === previous) return draw(...args)
          // Rendering the scene also calls render for its shadows.
          const key = piece, prepared = compiled.has(human.object.children[0])
          piece = ''
          performance.mark(key + ':draw')
          draw(...args)
          performance.mark(key + ':shown')
          results.push({ piece: key, programs: programs - before, prepared })
        }
      },
    })
    const root = document.body.firstElementChild!.shadowRoot!
    let previous: Object3D | undefined
    root.addEventListener('change', event => {
      if (results.length >= 3 || !(event.target instanceof HTMLSelectElement)) return
      previous = human?.object.children[0]
      before = programs
      piece = event.target.value
      performance.mark(piece + ':start')
    }, true)
    const arrivals: number[] = []
    async function undoDuringFitting() {
      // Give the other person every chance to arrive before the new boots.
      const other = createCharacter({ person: { seed: 19 } })
      await people.prepare([personOf(other)], { clothes: clothesOf(other), sooner: true })
      human.object.addEventListener('childadded', () => arrivals.push(human.person.seed))
      const shoes = root.querySelector<HTMLSelectElement>('select[aria-label=Shoes]')!
      shoes.value = 'boots'
      shoes.dispatchEvent(new Event('change', { bubbles: true }))
      editor.open(other)
      root.querySelector<HTMLButtonElement>('button[aria-label=Undo]')!.click()
    }
    Object.assign(window, { editor, results, undoDuringFitting, arrivals, snapshot: () => ({
      sheet: editor.character.clothes, shown: human.character.clothes, aborted: requests.map(s => s.aborted), pictures, gaps,
      exact: JSON.stringify(human.person) === JSON.stringify(personOf(editor.character)),
    }) })
  })
  const ready = async () => {
    await page.locator('canvas[aria-busy=false], [role=alert]:visible').first().waitFor()
    const alert = page.getByRole('alert')
    if (await alert.isVisible()) throw new Error(await alert.innerText())
  }
  await ready()
  // Chrome reports thread CPU time in microseconds for each performance mark.
  const cdp = await page.context().newCDPSession(page)
  const marks = new Map<string, number>()
  cdp.on('Tracing.dataCollected', ({ value }) => {
    for (const { name, tts } of value) if (tts !== undefined) marks.set(name, Number(tts))
  })
  await cdp.send('Tracing.start', { categories: 'blink.user_timing', transferMode: 'ReportEvents' })
  const select = (name: string) => page.getByRole('combobox', { name, exact: true })
  for (const [place, piece] of [['Socks', 'knee'], ['Bottom', 'shorts'], ['Top', 'turtleneck']]) {
    console.log(place, piece)
    await select(place).selectOption(piece)
    await ready()
  }
  const ended = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve))
  await cdp.send('Tracing.end')
  await ended
  const results = await page.evaluate<{ piece: string; programs: number; prepared: boolean }[]>('results')
  const swaps = results.map(row => {
    const ms = (start: string, end: string) => (marks.get(row.piece + ':' + end)! - marks.get(row.piece + ':' + start)!) / 1000
    return { ...row, compileCPU: ms('compile', 'compiled') || 0, drawCPU: ms('draw', 'shown'), totalCPU: ms('start', 'shown') }
  })
  console.table(swaps)
  writeFileSync(dir + '/swaps.json', JSON.stringify({ revision, browser: browser.version(), viewport, swaps }, null, 2) + '\n')
  const labels: Record<string, string[]> = {}, clipped: string[] = []
  for (const language of ['en', 'pt-BR']) {
    await page.evaluate(`editor.language = "${language}"`)
    labels[language] = await page.locator('.select option').allTextContents()
    clipped.push(...await page.locator('.select select').evaluateAll((inputs: HTMLSelectElement[]) => {
      const text = document.createElement('canvas').getContext('2d')!
      return inputs.flatMap(input => {
        const css = getComputedStyle(input)
        text.font = css.font
        const available = input.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - 24
        return [...input.options].map(o => o.text).filter(label => text.measureText(label).width > available)
      })
    }))
    for (const part of ['top', 'bottom']) {
      await page.locator('.panel').evaluate((panel, top) => { panel.scrollTop = top ? 0 : panel.scrollHeight }, part === 'top')
      await page.screenshot({ path: `${dir}/${language}-${part}.png` })
    }
  }
  const heading = await page.locator('.select span').last().textContent()
  const socks = await select('Meias').locator('option[value=""]').textContent()
  await page.getByRole('button', { name: 'Cabelo', exact: true }).click()
  const beard = await select('Barba').locator('option[value=none]').textContent()
  await page.getByRole('button', { name: 'Roupa', exact: true }).click()
  await page.evaluate('editor.language = "en"')
  // Pick the first cut again before the canceled preparation has settled.
  await page.locator('.panel').evaluate(panel => {
    for (const value of ['boots', 'sneakers', 'boots']) {
      const shoes = panel.querySelector<HTMLSelectElement>('select[aria-label="Shoes"]')!
      shoes.value = value
      shoes.dispatchEvent(new Event('change', { bubbles: true }))
    }
  })
  await ready()
  const state = await page.evaluate<{ sheet: CharacterClothes; shown: CharacterClothes; aborted: boolean[]; pictures: number; gaps: number; exact: boolean }>('snapshot()')
  await page.getByRole('button', { name: 'Top #336b65' }).click()
  await ready()
  const dyed = await page.evaluate<typeof state>('snapshot()')
  // Unlike a swatch, a color picker keeps the same panel alive for the whole gesture.
  await page.getByLabel('Top · Color').fill('#ff0088')
  await page.getByLabel('Bottom · Color').fill('#009988')
  await ready()
  const picked = await page.evaluate<typeof state>('snapshot()')
  await select('Top').selectOption('tshirt')
  await ready()
  const changed = await page.evaluate<typeof state>('snapshot()')
  // A new cut requested while the weight is being fitted must supersede that request.
  await page.locator('.panel').evaluate(async panel => {
    const root = panel.getRootNode() as ShadowRoot
    const tab = (label: string) => root.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!.click()
    tab('Body')
    const weight = panel.querySelector<HTMLInputElement>('input[aria-label=Weight]')!
    weight.valueAsNumber += 10
    weight.dispatchEvent(new Event('input', { bubbles: true }))
    weight.dispatchEvent(new Event('change', { bubbles: true }))
    tab('Clothes')
    await new Promise(resolve => setTimeout(resolve, 300))
    const shoes = panel.querySelector<HTMLSelectElement>('select[aria-label=Shoes]')!
    shoes.value = 'sneakers'
    shoes.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await ready()
  const combined = await page.evaluate<typeof state>('snapshot()')
  await page.evaluate('undoDuringFitting()')
  await ready()
  const undone = await page.evaluate<typeof state>('snapshot()')
  const arrivals = await page.evaluate<number[]>('arrivals')
  const report = { revision, browser: browser.version(), viewport, swaps, labels, heading, socks, beard, clipped, state, dyed, picked, changed, combined, undone, arrivals, errors }
  writeFileSync(dir + '/checks.json', JSON.stringify(report, null, 2) + '\n')
  assert.deepEqual(errors, [])
  test('the first draw uses prepared materials and reuses WebGL programs', () => {
    assert.deepEqual(swaps.map(s => s.piece), ['knee', 'shorts', 'turtleneck'])
    assert(swaps.every(s => s.programs <= 1 && s.prepared && s.drawCPU > 0))
    assert(combined.pictures > swaps.length)
    assert.equal(combined.gaps, 0)
  })
  test('only the last choice wins, even when it repeats the first', () => {
    assert.deepEqual(state.shown, state.sheet)
    assert.equal(state.sheet.shoes.piece, 'boots')
    assert.deepEqual(state.aborted.slice(-3), [true, true, false])
  })
  test('manual changes keep the pattern and a swatch needs no new fitting', () => {
    assert.deepEqual(state.sheet.top, { piece: 'turtleneck', color: '#5278ab', pattern: 'stripes' })
    assert.deepEqual(dyed.aborted, state.aborted)
    assert.deepEqual(dyed.shown.top, { ...state.sheet.top, color: '#336b65' })
  })
  test('the garment names fit in both languages', () => {
    assert.deepEqual(clipped, [])
    assert.equal(heading, 'Calçados')
    assert(labels.en.includes('T-shirt'))
    for (const name of ['Camiseta', 'Gola alta', 'Calça', 'Bermuda', 'Cano curto', 'Até o joelho', 'Sapatos', 'Tênis', 'Botas']) assert(labels['pt-BR'].includes(name), name)
  })
  test('a new cut keeps the colors picked on this garment and the others', () => {
    assert.equal(picked.shown.top.color, '#ff0088')
    assert.equal(picked.shown.bottom.color, '#009988')
    assert.deepEqual(changed.sheet, { ...picked.shown, top: { ...picked.shown.top, piece: 'tshirt' } })
    assert.deepEqual(changed.shown, changed.sheet)
  })
  test('the empty options agree with Meias and Barba in Portuguese', () => {
    assert.deepEqual([socks, beard], ['Nenhuma', 'Nenhuma'])
  })
  test('a pending weight and a new cut go straight into one change', () => {
    assert.equal(combined.exact, true)
    assert.equal(combined.shown.shoes.piece, 'sneakers')
    assert.deepEqual(combined.shown, combined.sheet)
    assert.deepEqual(combined.aborted, changed.aborted)
  })
  test('undo during a fitting never puts the discarded person in the scene', () => {
    assert.deepEqual(arrivals, [7])
    assert.equal(undone.exact, true)
    assert.equal(undone.shown.shoes.piece, 'boots')
    assert.deepEqual(undone.shown, undone.sheet)
  })
} finally {
  await browser.close()
  await server.close()
}
