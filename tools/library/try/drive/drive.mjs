// REPO=<checkout> [SOFT=1] node drive/drive.mjs [name ...] : opens each project, checks that somebody stands there and walks, takes pictures and writes what was found.
// SOFT draws without a graphics card, with WebGL 2, as the machines of GitHub have to, and runs only the pieces of code of the documentation that come to their end there.
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { createRequire } from 'node:module'
const { chromium } = createRequire(process.env.REPO + '/')('playwright')
const P = new URL('..', import.meta.url).pathname, TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.css': 'text/css', '.txt': 'text/plain; charset=utf-8', '.webp': 'image/webp' }
const files = (root, port, cors) => new Promise((ok) => {
  const s = createServer((q, a) => {
    let f = join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); try { if (!existsSync(f) || (statSync(f).isDirectory() && !existsSync(join(f, 'index.html')))) f += '.html'; if (statSync(f).isDirectory()) f = join(f, 'index.html'); const b = readFileSync(f)
      a.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream', ...(cors && { 'access-control-allow-origin': '*' }) }).end(b) } catch { a.writeHead(404).end() }
  }).listen(port, () => ok(() => s.close()))
})
const run = (cwd, cmd, args, port) => new Promise((ok, no) => {
  const p = spawn(cmd, args, { cwd, detached: true, stdio: 'ignore', env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' } }), end = () => { try { process.kill(-p.pid) } catch {} }
  let n = 0; const ask = () => fetch(`http://localhost:${port}/`).then(() => ok(end), () => ++n > 100 ? (end(), no(new Error('no server'))) : setTimeout(ask, 200)); ask()
})
const JOBS = {
  'three-184': [() => files(P + 'range', 4864), 'http://localhost:4864/?three=t184'],
  'three-185': [() => files(P + 'range', 4865), 'http://localhost:4865/?three=t185'],
  'three-186': [() => files(P + 'range', 4866), 'http://localhost:4866/?three=t186'],
  'three-187': [() => files(P + 'range', 4867), 'http://localhost:4867/?three=t187'],
  'vite-dev': [() => run(P + 'vite', 'npx', ['vite', '--port', '4811', '--strictPort'], 4811), 'http://localhost:4811/'],
  'vite-build': [() => files(P + 'vite/dist', 4812), 'http://localhost:4812/'],
  'vite-webgl2': [() => files(P + 'vite/dist', 4813), 'http://localhost:4813/?webgl'],
  cdn: [async () => { const a = await files(P + 'cdn/page', 4801), b = await files(P + 'cdn', 4802, true); return () => (a(), b()) }, 'http://localhost:4801/'],
}
const extra = {
  // the same page: what is left after twenty people came and went, what a picture costs, what else they do, and errors
  async more(browser, said) {
    const end = await files(P + 'vite/dist', 4841), page = await browser.newPage({ viewport: { width: 900, height: 700 } })
    try {
      page.on('pageerror', (e) => said.push('THROWN ' + e.message.slice(0, 300)))
      await page.goto('http://localhost:4841/'); await page.waitForFunction(() => window.T?.human, null, { timeout: 60000 }); await page.waitForTimeout(6000)
      const out = await page.evaluate(async () => {
        const { people, renderer, human, camera } = window.T, wait = (ms) => new Promise((r) => setTimeout(r, ms)), read = () => ({ geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, buffers: renderer.info.memory.attributes ?? null, bytes: renderer.info.memory.total ?? null, heap: Math.round(performance.memory.usedJSHeapSize / 1e6) })
        const readings = [], made = []
        for (let round = 0; round < 4; round++) {
          const t = performance.now(), some = await Promise.all([0, 1, 2].map((i) => people.add({}, { at: [i - 1, 0, -1.5] })))
          made.push(Math.round((performance.now() - t) / 3)); await wait(700)
          const full = read(); for (const h of some) people.remove(h); await wait(500); readings.push({ full, empty: read() })
        }
        const costs = []; for (let i = 0; i < 240; i++) { const t = performance.now(); people.step(1 / 60); costs.push(performance.now() - t) } costs.sort((a, b) => a - b)
        human.do('walk'); const walking = []; for (let i = 0; i < 240; i++) { const t = performance.now(); people.step(1 / 60); walking.push(performance.now() - t) } walking.sort((a, b) => a - b)
        const errors = []; for (const f of [() => people.add({ height: 168 }), () => people.add({ colour: 3 }), () => human.do('fly'), () => human.do('walk', { to: 'there' })]) try { await f(); errors.push('accepted') } catch (e) { errors.push(e.message) }
        await people.change(human, { weight: 84, hair: { style: 'afro' } }, { shirt: '#7a2e2e' }).catch((e) => errors.push('change: ' + e.message))
        return { readings, made, standing: [costs[120], costs[228]], walking: [walking[120], walking[228]], errors }
      })
      for (const [name, how] of [['run', ['run']], ['crouch', ['crouch']], ['stand', ['stop']]]) { await page.evaluate((how) => { window.T.human.place({ at: [0, 0, 0], facing: 0.6 }); window.T.human.do(...how) }, how); await page.waitForTimeout(name === 'run' ? 900 : 2000); await page.screenshot({ path: `${P}shots/do-${name}.png` }) }
      return out
    } finally { await page.close(); end() }
  },
  async glb(browser, said) {
    const end = await files(P + 'vite/dist', 4842)
    try {
      const page = await browser.newPage({ viewport: { width: 600, height: 700 } }); page.on('pageerror', (e) => said.push('THROWN ' + e.message.slice(0, 300))); page.on('console', (m) => m.type() !== 'log' && said.push(m.text().slice(0, 200)))
      await page.goto('http://localhost:4842/glb.html'); await page.waitForFunction(() => window.GLB, null, { timeout: 60000 })
      const { bytes, ...told } = await page.evaluate(() => window.GLB); writeFileSync(P + 'vite/dist/person.glb', Buffer.from(bytes.join(''), 'base64')); writeFileSync(P + 'shots/person.glb', Buffer.from(bytes.join(''), 'base64')); await page.close()
      const old = await browser.newPage({ viewport: { width: 600, height: 800 } }); old.on('pageerror', (e) => said.push('OLD THROWN ' + e.message.slice(0, 300)))
      await old.goto('http://localhost:4842/old.html'); await old.waitForFunction(() => window.OLD, null, { timeout: 60000 })
      const shot = async (name, ...a) => { await old.evaluate((a) => window.OLD.show(...a), a); await old.screenshot({ path: `${P}shots/${name}.png` }) }
      const L = await old.evaluate(() => window.OLD.length); for (const i of [0, 1, 2]) await shot(`old-${i}`, (L * i) / 4, [2.2, 1.3, 3.2], [0, 0.88, 0]); await shot('old-face', 0, [0.25, 1.6, 0.9], [0, 1.52, 0.03])
      return { told, old: await old.evaluate(() => ({ said: window.OLD.said, problem: window.OLD.problem })) }
    } finally { end() }
  },
}
// the public page on a wide screen and on a phone: somebody stands and walks, Portuguese opens, and the link in the footer opens the licenses
extra.page = async (browser, said) => {
  const end = await files(P + 'page', 4843), out = {}
  try {
    for (const [name, viewport, phone] of [['wide', { width: 1440, height: 900 }, false], ['phone', { width: 390, height: 844 }, true]]) {
      const context = await browser.newContext({ viewport, deviceScaleFactor: 2, isMobile: phone, hasTouch: phone }), page = await context.newPage(), shot = (what) => page.screenshot({ path: `${P}shots/page-${name}-${what}.png` })
      page.on('pageerror', (e) => said.push('THROWN ' + e.message.slice(0, 300)))
      await page.goto('http://localhost:4843/'); await page.waitForFunction(() => document.querySelector('.stage canvas')?.dataset.shown, null, { timeout: 60000 }); await shot('stand')
      await page.locator('#walk').click(); await page.waitForFunction(() => document.querySelector('.stage canvas').dataset.walked, null, { timeout: 60000 }); await page.waitForTimeout(1800); await shot('walk')
      await page.goto('http://localhost:4843/pt'); await page.waitForTimeout(500); await shot('pt'); const language = await page.evaluate(() => document.documentElement.lang)
      if (!language.startsWith('pt')) said.push(`THROWN /pt is in ${language}`)
      await page.locator('footer a[href="/licenses"]').click(); await page.waitForURL('**/licenses'); await shot('licenses')
      out[name] = await page.evaluate(() => ({ title: document.querySelector('h1').textContent, wide: document.documentElement.scrollWidth, screen: innerWidth, smallest: Math.min(...[...document.querySelectorAll('body *')].filter((e) => e.getClientRects().length && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())).map((e) => parseFloat(getComputedStyle(e).fontSize))) }))
      if (out[name].wide > out[name].screen) said.push(`THROWN the licenses are wider than a ${name} screen`)
      await context.close()
    }
    return out
  } finally { end() }
}
// a canvas without a height, and then with one; and a camera that is not a number, which is what the page had without its style
extra.size = async (browser, said) => {
  const end = await files(P + 'vite/dist', 4845), site = await files(process.env.PAGE ?? P + 'page', 4846), out = {}
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } }), heard = []
    page.on('pageerror', (e) => heard.push('THROWN ' + e.message.slice(0, 200))); page.on('console', (m) => ['error', 'warning'].includes(m.type()) && heard.push(m.text().slice(0, 300)))
    await page.addInitScript(() => addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.id = 'flat'; s.textContent = 'canvas { height: 0 !important; }'; document.head.append(s) }))
    await page.goto('http://localhost:4845/'); await page.waitForFunction(() => window.T?.human, null, { timeout: 60000 }); await page.waitForTimeout(1500)
    const size = () => page.evaluate(() => { const c = document.querySelector('canvas'); return { page: [c.clientWidth, c.clientHeight], drawn: [c.width, c.height] } })
    out.flat = { ...(await size()), heard: heard.splice(0) }
    await page.evaluate(() => document.querySelector('#flat').remove()); await page.waitForTimeout(1500); await page.screenshot({ path: `${P}shots/size-grown.png` }); out.grown = { ...(await size()), heard: heard.splice(0) }
    await page.evaluate(() => { window.T.camera.position.x = NaN; window.T.controls.enabled = false }); await page.waitForTimeout(500); out.lostCamera = [...new Set(heard.splice(0))]
    await page.close()
    for (const styled of [true, false]) {
      const bare = await browser.newPage({ viewport: { width: 900, height: 700 } }), thrown = []; bare.on('pageerror', (e) => thrown.push(e.message.slice(0, 200)))
      if (!styled) await bare.route('**/*.css', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }))
      await bare.goto('http://localhost:4846/'); await bare.waitForTimeout(6000)
      out[styled ? 'page' : 'pageWithoutStyle'] = { canvas: await bare.evaluate(() => { const c = document.querySelector('canvas'); return [c.clientWidth, c.clientHeight] }), thrown: thrown.length, first: thrown[0] }; await bare.close()
    }
    return out
  } finally { end(); site() }
}
// three's own lights with their shadows as they come: before, after, and as it should be
extra.shadow = async (browser, said) => {
  const end = await files(P + 'vite/dist', 4847), out = {}
  const open = async (query, scale = 2) => {
    const page = await browser.newPage({ viewport: { width: 700, height: 800 }, deviceScaleFactor: scale }); page.on('pageerror', (e) => said.push(`${query} THROWN ${e.message.slice(0, 300)}`)); page.on('console', (m) => ['error', 'warning'].includes(m.type()) && said.push(`${query} ${m.text().slice(0, 400)}`))
    await page.goto(`http://localhost:4847/shadow.html?${query}`); await page.waitForFunction(() => window.S, null, { timeout: 60000 }); await page.waitForTimeout(800); return page
  }
  const shots = async (page, name, views) => { for (const v of views) { await page.evaluate((v) => window.S.look(v), v); await page.waitForTimeout(250); await page.screenshot({ path: `${P}shots/shadow-${name}-${v}.png` }) } }
  const guard = async (name, f) => { try { out[name] = await f() } catch (e) { out[name] = 'FAILED ' + e.message.slice(0, 300) } console.log('  shadow', name, JSON.stringify(out[name] ?? 'ok')) }
  try {
    const ALL = ['whole', 'neck', 'feet', 'side', 'back']
    await Promise.all(['directional', 'spot', 'point'].map((light) => guard(light, async () => {
      const page = await open(`light=${light}&off`); await shots(page, `${light}-off`, ALL)
      for (const n of [1, 1.5, 2, 3]) { await page.evaluate((n) => { window.S.texels.value = n; window.S.lift(true) }, n); await page.waitForTimeout(500); await shots(page, `${light}-${n}`, ALL) }
      if (readFileSync(`${P}shots/shadow-${light}-off-neck.png`).equals(readFileSync(`${P}shots/shadow-${light}-2-neck.png`))) said.push(`${light}: before and after are the same picture`)
      await page.close(); const truth = await open(`light=${light}&off&truth`); await shots(truth, `${light}-truth`, ALL); await truth.close()
    })))
    await guard('cost', async () => { const page = await open('light=directional'); await page.evaluate(() => window.S.look('neck')); const cost = await page.evaluate(() => window.S.cost(6, 40)); await page.close(); return cost })
    await guard('webgl', async () => { const page = await open('light=directional&webgl'); await shots(page, 'webgl-2', ['whole', 'neck']); await page.close() })
    await guard('studio', async () => {
      const page = await open('light=studio&off'), read = () => page.locator('canvas').screenshot(); await page.waitForTimeout(1500); const a = await read(), again = await read(); await page.evaluate(() => window.S.lift(true)); await page.waitForTimeout(1500); const b = await read()
      writeFileSync(P + 'shots/shadow-studio-off.png', a); writeFileSync(P + 'shots/shadow-studio-on.png', b); await page.close(); return { sameTwice: a.equals(again), same: a.equals(b) }
    })
    return out
  } finally { end() }
}
extra.run = async (browser, said) => {
  const end = await files(P + 'vite/dist', 4844), page = await browser.newPage({ viewport: { width: 900, height: 700 } })
  try {
    await page.goto('http://localhost:4844/'); await page.waitForFunction(() => window.T?.human, null, { timeout: 60000 }); await page.waitForTimeout(3000)
    await page.evaluate(() => { const { human } = window.T; human.place({ at: [-3, 0, 0], facing: Math.PI / 2 }); human.do('run', { heading: Math.PI / 2 }) })
    await page.waitForFunction(() => window.T.human.at[0] > -0.4, null, { timeout: 20000 }); await page.screenshot({ path: `${P}shots/do-run.png` })
    const t = await page.evaluate(() => ({ doing: window.T.human.doing, speed: window.T.human.speed }))
    return { ...t, fps: await page.evaluate(() => new Promise((ok) => { let n = 0; const from = performance.now(), f = () => (++n < 60 ? requestAnimationFrame(f) : ok(60000 / (performance.now() - from))); f() })) }
  } finally { await page.close(); end() }
}
/** Some at a time: eight pages that all make people would only wait for each other. */
const inTurn = async (many, list, f) => { const left = [...list.entries()]; await Promise.all(Array.from({ length: many }, async () => { for (let next; (next = left.shift()); ) await f(...next) })) }
const listening = (page) => { const heard = []; page.on('pageerror', (e) => heard.push('THROWN ' + e.message.slice(0, 300))); page.on('console', (m) => (m.type() === 'error' || (m.type() === 'warning' && /humanbuilder3d|GPUValidation|invalid/i.test(m.text()))) && heard.push(m.text().slice(0, 300))); page.on('response', (r) => r.status() >= 400 && !r.url().endsWith('/favicon.ico') && heard.push(`${r.status()} ${r.url()}`)); return heard }
const bad = (heard) => heard.filter((h) => !/favicon|Failed to load resource/.test(h))

// the examples exactly as they are, in development and built: a picture that moves, and nothing in the console
extra.examples = async (browser) => {
  const E = P + 'follow/examples/humanbuilder3d/examples/', dev = (name, port, ...args) => () => run(E + name, 'npx', [...args, String(port)], port), kinds = {
    'vite-dev': [4901, dev('vite', 4901, 'vite', '--strictPort', '--port')], 'vite-build': [4902, () => files(E + 'vite/dist', 4902)], 'own-lights-dev': [4903, dev('own-lights', 4903, 'vite', '--strictPort', '--port')], 'own-lights-build': [4904, () => files(E + 'own-lights/dist', 4904)],
    'react-three-fiber-dev': [4905, dev('react-three-fiber', 4905, 'vite', '--strictPort', '--port')], 'react-three-fiber-build': [4906, () => files(E + 'react-three-fiber/dist', 4906)], 'next-dev': [4907, dev('next', 4907, 'next', 'dev', '-p')], 'next-build': [4908, dev('next', 4908, 'next', 'start', '-p')], html: [4909, dev('html', 4909, 'serve', '.', '-l')],
    'builder-dev': [4910, dev('builder', 4910, 'vite', '--strictPort', '--port')], 'builder-build': [4911, () => files(E + 'builder/dist', 4911)], 'react-builder': [4912, () => files(E + 'react-three-fiber/dist', 4912), 'builder.html'],
  }, out = {}
  // next build and next dev share a folder, so the built one is served first
  await inTurn(3, ['next-build', 'vite-dev', 'vite-build', 'own-lights-dev', 'own-lights-build', 'react-three-fiber-dev', 'react-three-fiber-build', 'html', 'next-dev', 'builder-dev', 'builder-build', 'react-builder'], async (_, name) => {
    const [port, start, path = ''] = kinds[name]; let end, page
    try {
      end = await start(); page = await browser.newPage({ viewport: { width: 900, height: 700 } }); const heard = listening(page); await page.goto(`http://localhost:${port}/${path}`)
      const shot = () => page.locator('canvas').first().screenshot(); await page.locator('canvas').first().waitFor(); await page.waitForTimeout(6000)
      const one = await shot(); await page.waitForTimeout(1500); const two = await shot(); await page.waitForTimeout(2500); writeFileSync(`${P}shots/example-${name}.png`, await shot()); out[name] = { moves: !one.equals(two), heard: bad(heard) }
    } catch (e) { out[name] = { FAILED: e.message.slice(0, 300) } } finally { await page?.close(); end?.() }
  })
  return out
}
// the projects that somebody gets who types what the README and the guide say: the code of the README comes to its end, and with a graphics card a person moves in both
extra.follow = async (browser) => {
  const out = {}
  await inTurn(2, [['readme', 4930, 'follow/readme/project/dist'], ['guide', 4931, 'follow/guide/people/dist']], async (_, [name, port, folder]) => {
    if (process.env.SOFT && name === 'guide') return // she walks, which needs many pictures
    const end = await files(P + folder, port), page = await browser.newPage({ viewport: process.env.SOFT ? { width: 96, height: 96 } : { width: 900, height: 700 } }), heard = listening(page)
    try {
      await page.goto(`http://localhost:${port}/`, { waitUntil: 'commit', timeout: 120000 })
      if (name === 'readme') await page.waitForFunction(() => globalThis.DONE, null, { timeout: 120000 })
      const shot = () => page.locator('canvas').screenshot({ timeout: 120000 }); out[name] = { heard: bad(heard) }
      if (process.env.SOFT) return
      await page.waitForTimeout(6000); const one = await shot(); await page.waitForTimeout(1500); const two = await shot(); writeFileSync(`${P}shots/follow-${name}.png`, two); out[name] = { moves: !one.equals(two), heard: bad(heard) }
    } catch (e) { out[name] = { FAILED: e.message.slice(0, 300), heard } } finally { await page.close(); end() }
  })
  return out
}
// three lights with their shadows at once, and the oldest three.js the package allows; `own` shows the materials as the package brings them
extra.several = async (browser, said) => {
  const ends = [await files(P + 'vite/dist', 4848), await files(P + 'vite/dist-187', 4849)], out = {}
  try {
    await inTurn(3, [[4848, 'several'], [4849, 'several'], [4849, 'directional']].flatMap(([port, light]) => ['off', 'on', 'own'].map((how) => [port, light, how])), async (_, [port, light, how]) => {
      const page = await browser.newPage({ viewport: { width: 700, height: 800 }, deviceScaleFactor: 2 }), heard = listening(page)
      try {
        await page.goto(`http://localhost:${port}/shadow.html?light=${light}&${how}`); await page.waitForFunction(() => window.S, null, { timeout: 60000 }); const three = await page.evaluate(() => window.S.three), name = `${light}-${three}-${how}`
        for (const v of ['whole', 'neck', 'feet']) { await page.evaluate((v) => window.S.look(v), v); await page.waitForTimeout(400); await page.screenshot({ path: `${P}shots/shadow-${name}-${v}.png` }) }
        out[name] = bad(heard)
      } catch (e) { said.push(`THROWN ${light} ${port} ${how} ${e.message.slice(0, 200)}`) } finally { await page.close() }
    })
    return out
  } finally { for (const end of ends) end() }
}
// every piece of code of the public pages, each on a page of its own
extra.snippets = async (browser) => {
  const list = JSON.parse(readFileSync(P + 'snippets/list.json', 'utf8')), soft = JSON.parse(readFileSync(P + 'snippets/soft.json', 'utf8')), end = await files(P + 'snippets/dist', 4920), out = { ran: 0, of: list.length, wrong: {} }
  try {
    await inTurn(process.env.SOFT ? 2 : 4, list, async (i, name) => {
      if (process.env.SOFT && !soft.includes(name)) return
      // a processor draws few pixels a second, and a person who walks needs many pictures
      const page = await browser.newPage({ viewport: process.env.SOFT ? { width: 96, height: 96 } : { width: 500, height: 500 } }), heard = listening(page), from = Date.now()
      try { await page.goto(`http://localhost:4920/${i}.html${process.env.SOFT ? '?webgl' : ''}`, { waitUntil: 'commit', timeout: 120000 }); await page.waitForFunction(() => globalThis.DONE, null, { timeout: process.env.SOFT ? 120000 : 40000 }).catch(() => heard.push('it never came to its end')); await page.waitForTimeout(300) } catch (e) { heard.push(e.message.slice(0, 300)) } finally { await page.close() }
      out.ran++; console.log(`  ${name} ${((Date.now() - from) / 1000).toFixed(1)} s`); if (bad(heard).length) out.wrong[name] = [...new Set(bad(heard))]
    })
    return out
  } finally { end() }
}
const names = process.argv.slice(2).length ? process.argv.slice(2) : [...Object.keys(JOBS), ...Object.keys(extra)]
const browser = await chromium.launch({ channel: 'chromium', args: process.env.SOFT ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-features=WebGPU'] : ['--enable-unsafe-webgpu', '--enable-webgpu-developer-features', '--use-angle=metal'] }), found = {}
for (const name of names) {
  if (extra[name]) { const said = []; try { found[name] = { ...(await extra[name](browser, said)), said } } catch (e) { found[name] = { FAILED: e.message.slice(0, 400), said } } console.log(name, JSON.stringify(found[name])); continue }
  const [start, url] = JOBS[name], said = []; let end
  try {
    end = await start()
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } })
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && said.push(m.text().slice(0, 300))); page.on('pageerror', (e) => said.push('THROWN ' + e.message.slice(0, 400)))
    page.on('requestfailed', (r) => said.push('FAILED ' + r.url())); page.on('response', (r) => r.status() >= 400 && said.push(r.status() + ' ' + r.url()))
    const from = Date.now(); await page.goto(url)
    await page.waitForFunction(() => window.T?.human, null, { timeout: 60000 }); const ready = Date.now() - from
    await page.waitForTimeout(1200); await page.screenshot({ path: `${P}shots/${name}.png` })
    found[name] = { ready, ...(await page.evaluate(async () => {
      const { human, renderer, people } = window.T, from = human.at, job = human.do('walk', { to: [1, 0, 1] }), t = performance.now()
      await Promise.race([job.done, new Promise((r) => setTimeout(r, 9000))])
      return { backend: renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2', from, at: human.at, doing: human.doing, took: Math.round(performance.now() - t), humans: people.humans.size, memory: { ...renderer.info.memory }, calls: renderer.info.render.drawCalls }
    })), said }
    await page.close()
  } catch (e) { found[name] = { FAILED: e.message.slice(0, 300), said } } finally { end?.() }
  console.log(name, JSON.stringify(found[name]))
}
await browser.close(); writeFileSync(P + 'shots/found.json', JSON.stringify(found, null, 1))
const wrong = Object.entries(found).filter(([name, f]) => f.FAILED || f.said?.some((s) => s.startsWith('THROWN')) || (name === 'snippets' && Object.keys(f.wrong).length) || (['examples', 'follow'].includes(name) && Object.entries(f).some(([k, e]) => k !== 'said' && (e.FAILED || e.moves === false || e.heard.length))))
if (wrong.length) { console.error(`wrong: ${wrong.map(([name]) => name).join(', ')}`); process.exitCode = 1 }
