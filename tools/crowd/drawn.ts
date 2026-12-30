/**
 * What the `Crowd` of the package draws, held against an older demo and against itself with WebGL 2, from a folder of build.ts inside this repository:
 *   node tools/crowd/drawn.ts same <folder> <pictures> <older checkout>   the same moments drawn by both with WebGPU: the bytes of the pictures have to be the same
 *   node tools/crowd/drawn.ts both <folder> <pictures>                    WebGPU above, WebGL 2 below it, and what they differ by
 *   node tools/crowd/drawn.ts guests <folder>                             a thousand come and go, and twenty crowds are made and freed: what is left of them
 * An older checkout is a folder in this repository: `mkdir out/old && git archive <commit> src/crowd tools/crowd tools/preview | tar x -C out/old`.
 * Draw calls are counted where they go to the graphics chip, and not by three.js.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { chromium, type Page } from 'playwright'
import { createServer } from 'vite'
import { beside } from './beside.ts'

const [kind, folder, out = '', older] = process.argv.slice(2), here = relative(process.cwd(), folder)
if (!folder || !['same', 'both', 'guests'].includes(kind) || (kind !== 'guests' && !out) || (kind === 'same' && !older)) throw new Error('usage: node tools/crowd/drawn.ts same|both|guests <folder> [pictures] [older checkout]')
/** What is asked of the page, and the seconds of its pictures. */
const VIEWS: Record<string, { asked: Record<string, string | number>; width: number; height: number; at: number[] }> = {
  street: { asked: { scene: 'street', count: 200 }, width: 780, height: 1688, at: [0, 6.5, 17] },
  acts: { asked: { scene: 'acts', count: 4 }, width: 1080, height: 1350, at: [3, 8] },
  tall140: { asked: { scene: 'lines', count: 24, tall: 140 }, width: 1260, height: 400, at: [0] },
  tall480: { asked: { scene: 'lines', count: 5, tall: 480 }, width: 1400, height: 640, at: [0] },
}

interface Pass { depth: boolean; people: number[] }
/** `calls` holds how many are drawn by each call of a pass; `made` counts what the chip was given and what it gave back. */
interface Door { passes: Pass[]; made: Record<string, number> }
const door = () => {
  const passes: Pass[] = [], made: Door['made'] = {}, count = (name: string, by: number) => { made[name] = (made[name] ?? 0) + by }
  const wrap = (of: object | undefined, name: string, then: (self: never, args: number[], back: never) => void) => {
    const to = of as Record<string, (...a: unknown[]) => unknown> | undefined
    if (!to?.[name]) return
    const was = to[name]
    to[name] = function (this: unknown, ...a: unknown[]) { const back = was.apply(this, a); then(this as never, a as number[], back as never); return back }
  }
  const { GPUCommandEncoder: encoder, GPURenderPassEncoder: pass, GPUDevice: device, GPUBuffer: buffer, GPUTexture: texture, WebGL2RenderingContext: gl } = globalThis as unknown as Record<string, { prototype: object } | undefined>
  wrap(encoder?.prototype, 'beginRenderPass', (_, [how], back) => { const one: Pass = { depth: ![...(how as unknown as { colorAttachments: unknown[] }).colorAttachments].length, people: [] }; passes.push(one); (back as { one: Pass }).one = one })
  for (const name of ['draw', 'drawIndexed']) wrap(pass?.prototype, name, (self: { one: Pass }, a) => self.one.people.push(a[1] ?? 1))
  for (const name of ['Buffer', 'Texture', 'ShaderModule', 'RenderPipeline', 'RenderPipelineAsync']) wrap(device?.prototype, `create${name}`, () => count(name.replace('Async', ''), 1))
  wrap(buffer?.prototype, 'destroy', () => count('Buffer', -1))
  wrap(texture?.prototype, 'destroy', () => count('Texture', -1))
  wrap(gl?.prototype, 'bindFramebuffer', () => { if (passes.at(-1)?.people.length !== 0) passes.push({ depth: false, people: [] }) })
  for (const [name, n] of [['drawElements', -1], ['drawArrays', -1], ['drawElementsInstanced', 4], ['drawArraysInstanced', 3]] as const) wrap(gl?.prototype, name, (self: WebGL2RenderingContext, a) => {
    const one = passes.at(-1)!
    if (!one.people.length) one.depth = !!self.getParameter(self.FRAMEBUFFER_BINDING) && self.getFramebufferAttachmentParameter(self.FRAMEBUFFER, self.COLOR_ATTACHMENT0, self.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE) === self.NONE
    one.people.push(n < 0 ? 1 : a[n])
  })
  for (const name of ['Buffer', 'Texture', 'Program']) { wrap(gl?.prototype, `create${name}`, () => count(name, 1)); wrap(gl?.prototype, `delete${name}`, (_, [which]) => which && count(name, -1)) }
  Object.assign(window, { door: { passes, made } satisfies Door })
}
type Open = Window & { door: Door; gc?: () => void }

const server = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu', '--js-flags=--expose-gc', '--enable-precise-memory-info'] }), problems = new Set<string>()
const open = async (asked: Record<string, string | number>, width: number, height: number, from = ''): Promise<Page> => {
  const page = await browser.newPage({ viewport: { width, height } })
  await page.addInitScript(door)
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/404|GPU stall/.test(m.text())) problems.add(m.text()) }).on('pageerror', (e) => problems.add(e.message))
  await page.goto(`${server.resolvedUrls!.local[0]}${from}tools/crowd/stage/index.html?${new URLSearchParams(Object.entries({ folder: here, width, height, ...asked }).map(([k, v]) => [k, `${v}`]))}`)
  await page.waitForFunction('window.stage?.ready', undefined, { timeout: 240_000 }).catch((e) => { throw new Error([...problems].join('\n') || e.message) })
  return page
}
/** The picture of a moment, and who was drawn by each call. The last pass brings the picture to the screen. */
const shown = async (page: Page, seconds: number) => {
  const passes = await page.evaluate((s) => { const { passes } = (window as unknown as Open).door; passes.length = 0; window.stage.draw(s); return passes.filter((p) => p.people.length) }, seconds)
  return { png: await page.screenshot(), calls: passes.map(({ depth, people }) => `${depth ? 'shadow' : 'color'} ${people.join('+')}`).join(', ') }
}
const views = Object.entries(VIEWS)
try {
  if (out) mkdirSync(out, { recursive: true })
  if (kind === 'same') await Promise.all(views.map(async ([name, { asked, width, height, at }]) => {
    const [was, now] = await Promise.all([open(asked, width, height, `${relative(process.cwd(), older)}/`), open(asked, width, height)])
    for (const seconds of at) {
      const [a, b] = [await shown(was, seconds), await shown(now, seconds)], equal = a.png.equals(b.png)
      for (const [when, { png }] of [['before', a], ['after', b]] as const) writeFileSync(join(out, `${name}-${seconds}-${when}.png`), png)
      console.log(`${equal ? 'ok   ' : 'WRONG'} ${name} at ${seconds} s: ${equal ? 'the same bytes' : 'other bytes'}; before: ${a.calls}; after: ${b.calls}`)
      if (!equal) process.exitCode = 1
    }
    await Promise.all([was.close(), now.close()])
  }))
  else if (kind === 'both') for (const hard of [false, true]) await Promise.all(views.map(async ([name, { asked, width, height, at }]) => {
    // the two smooth the edges in their own way: without that, what is left is the difference in place and light
    const how = hard ? { ...asked, hard: 1 } : asked, [one, two] = await Promise.all([open(how, width, height), open({ ...how, gl: 1 }, width, height)])
    for (const seconds of at) {
      const [a, b] = [await shown(one, seconds), await shown(two, seconds)]
      await two.evaluate(() => { const { crowd, renderer, world, camera } = window.stage; crowd.object.visible = false; renderer.render(world, camera); crowd.object.visible = true })
      const { apart, picture } = await beside(two, a.png, b.png, await two.screenshot())
      writeFileSync(join(out, `${name}-${seconds}${hard ? '-hard' : ''}.png`), picture)
      console.log(`${name} at ${seconds} s, ${hard ? 'hard' : 'smooth'} edges, steps of 255 between the two on people and their shadows: ${JSON.stringify(apart)}; WebGPU: ${a.calls}; WebGL 2: ${b.calls}`)
    }
    await Promise.all([one.close(), two.close()])
  }))
  else await Promise.all(([{}, { gl: 1 }] as Record<string, number>[]).map(async (mode) => {
    const page = await open({ scene: 'street', count: 14, shadow: 256, swap: 8, ...mode }, 96, 208), rows = await page.evaluate(async () => {
      const { crowd, renderer, world, camera, data, create } = window.stage, { made, passes } = (window as unknown as Open).door, rows: string[] = []
      const settled = async () => { for (let i = 0; i < 3; i++) { await new Promise((ok) => setTimeout(ok, 50)); (window as unknown as Open).gc!() } }
      const say = async (when: string) => { await settled(); const { memory } = performance as unknown as { memory: { usedJSHeapSize: number } }, { geometries, textures, total } = renderer.info.memory as unknown as Record<string, number>; rows.push(`${when.padEnd(44)} heap ${(memory.usedJSHeapSize / 1e6).toFixed(2)} MB; three.js: ${geometries} geometries, ${textures} textures, ${total} bytes; chip: ${JSON.stringify(made)}`) }
      const picture = () => { passes.length = 0; crowd.step(1 / 60); renderer.render(world, camera) }
      let seed = 1
      const chance = () => (seed = (seed * 48271) % 2147483647) / 2147483647
      const swap = (times: number) => {
        for (let i = 0; i < times; i++) {
          crowd.remove(crowd.people[Math.floor(chance() * crowd.people.length)])
          crowd.add({ at: [chance() * 30 - 15, 0, -20 - chance() * 90], facing: chance() * 6.28, moves: ['walk'], since: chance() * 3 })
        }
      }
      window.stage.draw(0)
      for (let i = 0; i < 30; i++) picture()
      await say(`${crowd.people.length} people`)
      for (let i = 0; i < 50; i++) picture()
      await say('50 pictures, nobody comes or goes')
      for (let i = 1; i <= 50; i++) { swap(20); picture(); if (i % 25 === 0) await say(`${i * 20} came and went, 20 before each picture`) }
      for (let i = 1; i <= 10_000; i++) { swap(10); crowd.step(1 / 60); if (i % 5000 === 0) await say(`${i * 10} more, without a picture`) }
      // down to nobody and up again: no shader is made for a net that draws nobody or one person
      const most = crowd.people.length, before = JSON.stringify(made)
      while (crowd.people.length) { crowd.remove(crowd.people[0]); picture() }
      for (let i = 0; i < most; i++) { crowd.add({ at: [0, 0, -15 - i * 7] }); picture() }
      rows.push(`down to nobody and up to ${most}: the chip was given ${before === JSON.stringify(made) ? 'nothing new' : `more: ${JSON.stringify(made)}`}`)
      for (let i = 1; i <= 20; i++) {
        const other = await create({ renderer, camera, data, most })
        world.add(other.object)
        for (let k = 0; k < most; k++) other.add({ at: [k - most / 2, 0, -30] })
        passes.length = 0
        other.step(0)
        renderer.render(world, camera)
        other.dispose()
        if (i === 1 || i % 10 === 0) await say(`${i} other crowds made and freed`)
      }
      return rows
    })
    console.log([`${'gl' in mode ? 'WebGL 2' : 'WebGPU'}`, ...rows].join('\n  '))
    await page.close()
  }))
  if (problems.size) { console.log([...problems].slice(0, 5).join('\n')); process.exitCode = 1 }
} finally {
  await browser.close()
  await server.close()
}
