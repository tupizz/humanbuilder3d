/** node tools/builder/browser.ts [demo|pair|legacy|example|react] [built folder or React project]. Run from the repository root. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { serve } from '../../site/serve.ts'
import { createCharacter, fromLink, readCharacter, toLink, writeCharacter } from '../../src/index.ts'

const [, , which = 'demo', built] = process.argv
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const dev = (!built || which === 'react') && await createServer({ root: built, server: { port: 0, host: '127.0.0.1', watch: null, hmr: false }, logLevel: 'error' })
if (dev) await dev.listen()
const site = dev ? { base: dev.resolvedUrls!.local[0].slice(0, -1), close: () => dev.close() } : await serve(built)
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
const viewport = { width: 390, height: 844 }, film = which === 'demo' && process.env.FILM
const page = await browser.newPage({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 1,
  permissions: ['clipboard-read', 'clipboard-write'], ...(film && { recordVideo: { dir: 'out/raw', size: viewport } }) })
page.setDefaultTimeout(150_000)
const errors: string[] = [], observations: unknown[] = []
page.on('pageerror', (error) => { console.error(error.message); errors.push(error.message) })
page.on('console', (m) => { if (m.type() === 'error') console.error(m.text()) })
if (film) await page.addInitScript(() => {
  // Show where each touch lands in the recording.
  document.addEventListener('pointerdown', (event) => {
    const at = document.createElement('div')
    at.style.cssText = 'position:fixed;z-index:20;width:26px;height:26px;border:2px solid #fff;border-radius:50%;background:#315d5188;pointer-events:none;transform:translate(-50%,-50%)'
    const move = (p: PointerEvent) => { at.style.left = p.clientX + 'px'; at.style.top = p.clientY + 'px' }
    move(event)
    document.body.append(at)
    document.addEventListener('pointermove', move)
    const end = () => {
      document.removeEventListener('pointermove', move)
      document.removeEventListener('pointerup', end)
      document.removeEventListener('pointercancel', end)
      setTimeout(() => at.remove(), 350)
    }
    document.addEventListener('pointerup', end)
    document.addEventListener('pointercancel', end)
  }, true)
})
// site/demo.ts writes the address up to 120 ms after a change, so nobody reads it sooner than that.
const settled = () => page.waitForTimeout(200)
const ready = async () => { await page.locator('canvas[aria-busy=false]').first().waitFor(); await settled() }
const shot = async (name: string) => {
  await ready()
  await page.screenshot({ path: `out/pr/${name}.png` })
  console.log(name)
  observations.push({ name, width: page.viewportSize()!.width })
}
const button = (name: string) => page.getByRole('button', { name, exact: true })
const tap = async (name: string) => { await button(name).tap(); await settled() }
const character = () => fromLink(page.url())
const file = async (name: string) => { await tap('File'); await tap(name) }
const download = async () => {
  const got = page.waitForEvent('download')
  await file('Save file')
  return readFileSync(await (await got).path(), 'utf8')
}
const drag = async (name: string, to: number) => {
  const slider = page.getByRole('slider', { name, exact: true }), { x, y, width, height } = (await slider.boundingBox())!
  const touch = await page.context().newCDPSession(page)
  const at = (share: number) => [{ x: x + width * share, y: y + height / 2 }]
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0.35) })
  for (const share of [0.47, 0.55, to]) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(share) })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await touch.detach()
  await settled()
}
const targets = async () => {
  const small = await page.locator('button:visible, input:visible, select:visible, a:visible').evaluateAll((nodes) => nodes.filter((node) => {
    const rect = node.getBoundingClientRect()
    return rect.width < 44 || rect.height < 44
  }).map((node) => node.outerHTML.slice(0, 100)))
  assert.deepEqual(small, [])
}
mkdirSync('out/pr', { recursive: true })
try {
  if (which === 'example' || which === 'react') {
    const path = site.base + (which === 'react' ? '/builder.html' : '/')
    await page.goto(path + '?character=broken')
    assert.match(await page.getByRole('alert').innerText(), /character in this link/)
    assert.ok(await button('Undo').isDisabled())
    await shot(which + '-invalid')
    const visitor = createCharacter({ name: 'Luz', person: { seed: 10 } })
    await page.goto(path + '?' + toLink(visitor))
    assert.equal(await page.locator('.name').inputValue(), 'Luz')
    assert.ok(await button('Undo').isDisabled())
  }
  if (which === 'react') {
    await page.addInitScript(() => {
      const hosts = { added: 0, removed: 0 }
      Object.assign(window, { hosts })
      new MutationObserver((records) => {
        for (const record of records) if ((record.target as Element).tagName === 'MAIN') {
          hosts.added += record.addedNodes.length
          hosts.removed += record.removedNodes.length
        }
      }).observe(document, { childList: true, subtree: true })
    })
    await page.goto(site.base + '/builder.html')
    await shot('react')
    const counts = await page.evaluate('window.hosts')
    observations.push({ mounts: counts, canvases: await page.locator('canvas').count() })
    assert.deepEqual(counts, { added: 2, removed: 1 })
    assert.equal(await page.locator('canvas').count(), 1)
    await tap('Hair')
    assert.equal(await button('Hair').getAttribute('aria-pressed'), 'true')
  } else if (which === 'pair') {
    await page.route('**/pair.html', (route) => route.fulfill({ contentType: 'text/html', body: '<link rel="icon" href="data:,">' }))
    await page.goto(site.base + '/pair.html')
    await page.setViewportSize({ width: 840, height: 620 })
    await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><style>*{font:32px serif;color:red}button,canvas,input{display:none!important}body{display:flex;margin:0}article{width:420px;height:620px}#two{--hb-accent:#6e44bc}</style><article id="one"></article><article id="two"></article>')
    await page.evaluate(`(async () => {
      const { createBuilder } = await import('/src/builder/index.ts')
      const { createCharacter } = await import('/src/index.ts')
      const one = document.querySelector('#one'), two = document.querySelector('#two')
      const transient = createBuilder(one)
      transient.dispose()
      const a = createBuilder(one, { character: createCharacter({person:{seed:937, age:89, height:1.5}}), parts:['face','mood'] })
      const changes = []
      const b = createBuilder(two, { language:'pt', parts:['body','hair'], character:createCharacter({person:{seed:808,sex:1,height:2.08,fat:0.42,muscle:24}}), onChange(c){changes.push(c);c.person.age=0} })
      Object.assign(window,{a,b,changes})
    })()`)
    await page.locator('canvas[aria-busy=false]').nth(1).waitFor()
    await shot('pair')
    assert.equal(await button('Hair').count(), 0)
    assert.equal(await button('Corpo').count(), 1)
    const before = await page.evaluate('a.character')
    await page.locator('#two .name').focus()
    assert.equal(await page.evaluate(`a.open('  {"s=4":')`), false)
    assert.match(await page.getByRole('alert').innerText(), /JSON/)
    assert.equal(await page.evaluate('document.activeElement.parentElement.id'), 'two')
    assert.equal(await page.evaluate('a.open("?s=21")'), true)
    assert.equal(await page.evaluate('a.character.person.seed'), 21)
    assert.equal(await page.evaluate('document.activeElement.parentElement.id'), 'two')
    await page.evaluate((value) => (window as any).a.open(value), before)
    await tap('Sortear tudo')
    assert.deepEqual(before, await page.evaluate('a.character'))
    assert.equal(await page.evaluate('changes.length === 1 && b.character.person.age >= 18'), true)
    const older = createCharacter({ person: { seed: 6, age: 81, sex: 1, hair: { type: 'curly', style: 'curlytop' } } })
    await page.evaluate((value) => (window as any).b.open(value), older)
    await tap('Cabelo')
    await shot('loss')
    await page.getByRole('combobox', { name: 'Corte' }).selectOption('bald')
    const bare = await page.evaluate<typeof older>('b.character')
    await page.getByRole('combobox', { name: 'Corte' }).selectOption('curlytop')
    await shot('cut')
    const after = await page.evaluate<typeof older>('b.character')
    assert.deepEqual(after.person.hair, { ...older.person.hair, loss: 'none' })
    await tap('Desfazer')
    assert.deepEqual(await page.evaluate('b.character'), bare)
    await tap('Refazer')
    assert.deepEqual(await page.evaluate('b.character'), after)
    observations.push({ seed: older.person.seed, age: older.person.age, before: older.person.hair, after: after.person.hair, undoRestored: bare.person.hair })
    await page.evaluate('a.dispose();a.dispose();document.querySelector("#two").style.cssText="width:260px;height:320px"')
    assert.equal(await page.locator('#one > *').count(), 0)
    await page.locator('#one').evaluate((node) => node.remove())
    await page.setViewportSize({ width: 260, height: 320 })
    await shot('small')
    await targets()
    await page.evaluate('b.dispose()')
    await page.waitForFunction(() => document.querySelectorAll('article > *').length === 0)
    await page.waitForTimeout(800)
    assert.equal(page.workers().length, 0)
  } else if (which === 'legacy') {
    const old = '?s=82&view=face&hr.style=bob&do=walk&mood=smile&force=0.4&lang=pt'
    await page.goto(site.base + '/demo' + old)
    await shot('legacy')
    assert.equal(await button('Rosto').getAttribute('aria-pressed'), 'true')
    await tap('Arquivo')
    const got = page.waitForEvent('download')
    await tap('Salvar arquivo')
    assert.deepEqual(readCharacter(readFileSync(await (await got).path(), 'utf8')), fromLink(old))
    const who = createCharacter({ name: 'Júlia', person: { seed: 392 }, mood: { name: 'tired' } })
    await page.goto(site.base + '/demo?' + toLink(who) + '&lang=en&gl=1')
    await ready()
    assert.equal(await download(), writeCharacter(who))
    await page.setViewportSize({ width: 1200, height: 780 })
    await shot('desktop')
    await tap('Randomize all')
    await page.keyboard.press('Control+z')
    await page.waitForFunction(() => location.search.includes('_392_'))
    assert.deepEqual(character(), who)
    await page.keyboard.press('Control+Shift+z')
    await page.waitForFunction(() => !location.search.includes('_392_'))
    assert.notEqual(character().person.seed, who.person.seed)
  } else if (which === 'example') {
    await page.goto(site.base + '/')
    await shot('installed')
    await tap('Randomize all')
    await tap('Face')
    await shot('installed-face')
    assert.equal((await page.locator('canvas').count()), 1)
  } else {
    await page.goto(site.base + '/demo')
    await page.locator('#making .bones').waitFor()
    await page.screenshot({ path: 'out/pr/loading.png' })
    await shot('start')
    if (which !== 'first') {
      await targets()
      const name = page.getByRole('textbox', { name: 'Name' })
      await name.tap()
      await name.fill('Luz')
      await name.press('Enter')
      await drag('Age', 0.61)
      assert.ok(character().person.age > 56)
      await shot('body')
      await tap('Face')
      for (const label of ['Skin tone', 'Blush', 'Tan']) {
        const slider = page.getByRole('slider', { name: label })
        assert.match(await slider.getAttribute('aria-valuetext') ?? '', /%/)
        assert.doesNotMatch(await slider.evaluate((node) => node.parentElement!.innerText), /%/)
        assert.match(await slider.evaluate((node) => getComputedStyle(node).getPropertyValue('--tones')), /linear-gradient.*rgb/)
        assert.equal(await slider.evaluate((node) => getComputedStyle(node).backgroundImage), 'none', 'only the rounded track paints the gradient')
      }
      await drag('Skin tone', 0.68)
      await shot('face')
      // One slider moves one number and nothing else of the character.
      const only = async (name: string, group: 'face' | 'sides' | 'hair', key: string, to: number) => {
        const before = character()
        await page.getByRole('slider', { name, exact: true }).scrollIntoViewIfNeeded()
        await drag(name, to)
        const after = character(), values = after.person[group] as Record<string, number>, old = { ...before.person[group] } as Record<string, number>, from = before.version === 1 ? 0 : old[key]
        assert.equal(after.version, 2)
        assert.notEqual(values[key], from, name)
        const back = { ...after.person, [group]: { ...values, [key]: from } } as Record<string, unknown>
        if (before.version === 1) {
          // The people of the page were saved as version 1: the first slider adds the new numbers, every other one at rest.
          const added = [...Object.entries(back.face as object), ...Object.entries(back.sides as object)]
          assert.ok(added.length === 18 && added.every(([, v]) => v === 0), JSON.stringify(added))
          for (const [k, v] of Object.entries(back.hair as object)) if (!(k in before.person.hair)) assert.ok(k === 'part' || k === 'draw' || v === 0, k)
          back.hair = Object.fromEntries(Object.keys(before.person.hair).map((k) => [k, (back.hair as Record<string, unknown>)[k]]))
          delete back.face, delete back.sides
        }
        const { face: _, ...same } = before.person as unknown as Record<string, unknown>
        assert.deepEqual(back, before.version === 1 ? same : before.person)
        observations.push({ slider: name, from, to: values[key] })
      }
      await only('Tip', 'face', 'noseTip', 0.9)
      await shot('face-shape')
      await only('Smile', 'sides', 'smile', 0.8)
      await targets()
      await tap('Hair')
      const cut = page.getByRole('combobox', { name: 'Cut' })
      await page.getByRole('combobox', { name: 'Hair type' }).selectOption('wavy')
      await cut.selectOption('bob')
      await ready()
      const { face, sides } = character().person
      await only('Side', 'hair', 'part', 0.2)
      await only('Top', 'hair', 'volumeTop', 0.9)
      await only('Uneven ends', 'hair', 'tips', 0.95)
      await shot('hair-shape')
      await targets()
      const worn = character().person.hair
      await cut.selectOption('buzz')
      await settled()
      assert.equal(await page.getByRole('slider').count(), 0, 'a shaved head has nothing to part, wave or layer')
      assert.deepEqual(character().person.hair, { ...worn, style: 'buzz', loss: 'none' })
      assert.deepEqual([character().person.face, character().person.sides], [face, sides])
      await targets()
      await shot('hair')
      await tap('Clothes')
      await tap('Top #336b65')
      await targets()
      await shot('clothes')
      await tap('Mood')
      await tap('Smile')
      await targets()
      await shot('mood')
      await tap('Move')
      await tap('Walk')
      await shot('move')
      const expected = character()
      assert.equal(expected.person.hair.style, 'buzz')
      assert.equal(expected.clothes.top.color, '#336b65')
      assert.equal(expected.mood?.name, 'smile')
      assert.equal(expected.move?.name, 'walk')
      await tap('Run')
      await ready()
      await tap('Undo')
      assert.deepEqual(character(), expected)
      await shot('undo')
      await tap('File')
      await shot('actions')
      await tap('Save on device')
      const text = await download()
      assert.equal(text, writeCharacter(expected))
      await tap('Randomize all')
      await ready()
      await page.reload()
      await shot('reload')
      assert.notEqual(character().person.seed, expected.person.seed)
      const input = page.locator('input[type=file]')
      const upload = async (s: string) => {
        const chosen = page.waitForEvent('filechooser')
        await file('Open file')
        await (await chosen).setFiles({ name: 'luz.json', mimeType: 'application/json', buffer: Buffer.from(s) })
      }
      await upload(text)
      await page.waitForFunction(() => location.search.includes('Luz'))
      await shot('opened')
      assert.equal(await download(), text)
      await upload(text.replace('buzz', '<img src=x onerror=alert()>'))
      const why = page.getByRole('alert')
      await why.waitFor()
      assert.match(await why.innerText(), /person.hair.style.*<img/)
      assert.equal(await why.locator('img').count(), 0)
      assert.equal(await input.count(), 1)
      assert.deepEqual(character(), expected)
      await shot('rejected')
      await tap('Close')
      await tap('Randomize all')
      await file('Open from device')
      assert.deepEqual(character(), expected)
      await file('Copy link')
      assert.deepEqual(fromLink(await page.evaluate(() => navigator.clipboard.readText())), expected)
      await file('Copy code')
      assert.ok((await page.evaluate(() => navigator.clipboard.readText())).includes(toLink(expected)))
      const other = createCharacter({ person: { seed: 491 } })
      await page.locator('canvas').evaluate((canvas, text) => {
        const transfer = new DataTransfer()
        transfer.items.add(new File([text], 'other.json'))
        canvas.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }))
      }, writeCharacter(other))
      await page.waitForFunction(() => location.search.includes('_491_'))
      assert.deepEqual(character(), other)
      observations.push({ saved: expected, matches: 'file, reload + open, device, link, code', drop: other.person.seed })
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await page.close()
  if (film) await page.video()!.saveAs('out/raw/builder.webm')
  await browser.close()
  await site.close()
  writeFileSync(`out/pr/${which}.json`, JSON.stringify({ commit, command: `node tools/builder/browser.ts ${which}${built ? ' <folder>' : ''}`,
    chromium: browser.version(), viewport, touch: true, film: !!film, observations, errors }, null, 2))
}
