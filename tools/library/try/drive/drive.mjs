// REPO=<checkout> node drive/drive.mjs [name ...] : opens each project, checks that somebody stands there and walks, takes pictures and writes what was found
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { createRequire } from 'node:module'
const { chromium } = createRequire(process.env.REPO + '/')('playwright')
const P = new URL('..', import.meta.url).pathname, TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.css': 'text/css', '.txt': 'text/plain; charset=utf-8', '.webp': 'image/webp' }
const files = (root, port, cors) => new Promise((ok) => {
  const s = createServer((q, a) => {
    let f = join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); try { if (statSync(f).isDirectory()) f = join(f, 'index.html'); const b = readFileSync(f)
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
  html: [async () => { const a = await files(P + 'html/page', 4801), b = await files(P + 'html', 4802, true); return () => (a(), b()) }, 'http://localhost:4801/'],
  'r3f-dev': [() => run(P + 'r3f', 'npx', ['vite', '--port', '4821', '--strictPort'], 4821), 'http://localhost:4821/'],
  'r3f-build': [() => files(P + 'r3f/dist', 4822), 'http://localhost:4822/'],
  'next-dev': [() => run(P + 'next', 'npx', ['next', 'dev', '-p', '4831'], 4831), 'http://localhost:4831/'],
  'next-build': [() => run(P + 'next', 'npx', ['next', 'start', '-p', '4832'], 4832), 'http://localhost:4832/'],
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
extra.page = async (browser, said) => {
  const end = await files(P + 'page', 4843), out = {}
  try {
    for (const [name, viewport, phone] of [['wide', { width: 1440, height: 900 }, false], ['phone', { width: 390, height: 844 }, true]]) {
      const context = await browser.newContext({ viewport, deviceScaleFactor: 2, isMobile: phone, hasTouch: phone }), page = await context.newPage()
      page.on('pageerror', (e) => said.push('THROWN ' + e.message.slice(0, 300)))
      await page.goto('http://localhost:4843/'); await page.waitForTimeout(6000); await page.screenshot({ path: `${P}shots/page-${name}.png` })
      const link = page.locator('#licences'), seen = await link.evaluate((a) => { const r = a.getBoundingClientRect(), s = document.querySelector('#sheet'); return { top: r.top, bottom: r.bottom, screen: innerHeight, scrolls: s.scrollHeight - s.clientHeight } })
      await link.scrollIntoViewIfNeeded(); await page.waitForTimeout(300); await page.screenshot({ path: `${P}shots/page-${name}-end.png` })
      await link.click(); await page.waitForURL('**/licences.txt'); out[name] = { seen, starts: (await page.innerText('body')).slice(0, 60) }; await page.screenshot({ path: `${P}shots/page-${name}-text.png` }); await context.close()
    }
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
const names = process.argv.slice(2).length ? process.argv.slice(2) : [...Object.keys(JOBS), ...Object.keys(extra)]
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal'] }), found = {}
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
