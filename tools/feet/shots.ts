/**
 * Photographs where feet meet the floor, on the pages people use: `node tools/feet/shots.ts <folder> [name,name]`.
 * Ten people, the same ten in a scene that the page has turned, one alone, and feet close up in five poses, one of them on stairs and one with a foot in the air.
 * ROOT=<checkout> photographs the page of another commit with the same cameras, so that two folders can be laid side by side.
 */
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

/** `near` is how many meters around the feet fill the width of a picture, and `held` how many seconds after the first step on the stairs time stops. `turned` is how many degrees the page turns its scene. */
const SHOTS: { name: string; query: string; near: (number | undefined)[]; held?: number; turned?: number }[] = [
  { name: 'ten', query: 'view=life&measure=10&t=0', near: [3.4] },
  { name: 'ten-turned', query: 'view=life&measure=10&t=0', near: [3.4], turned: 40 },
  { name: 'alone', query: 'view=person&ui=0&t=0', near: [undefined, 0.9] },
  { name: 'alone-gl', query: 'view=person&ui=0&t=0&gl=1', near: [undefined, 0.9] },
  { name: 'walk', query: 'view=body&pose=walk&t=4.1', near: [1.1] },
  { name: 'squat', query: 'view=body&pose=squat&t=0', near: [0.9] },
  { name: 'raised', query: 'view=body&pose=kneeUp&t=0', near: [0.9] },
  { name: 'up', query: 'view=move&do=up', near: [1.1], held: 1.7 },
  { name: 'down', query: 'view=move&do=down', near: [1.1], held: 2.1 },
]
const [out, only] = process.argv.slice(2), root = resolve(process.env.ROOT ?? '.'), wanted = SHOTS.filter(({ name }) => !only || only.split(',').includes(name))
mkdirSync(out, { recursive: true })
const server = await createServer({ root, configFile: `${root}/vite.config.ts`, cacheDir: `${root}/out/.vite-feet${only ? `-${only}` : ''}`, server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] }), problems = new Set<string>()
const shoot = async ({ name, query, near, held, turned }: (typeof SHOTS)[number]) => {
  const page = await browser.newPage({ viewport: { width: 780, height: 520 }, deviceScaleFactor: 2 })
  page.setDefaultTimeout(240_000)
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && problems.add(`${name}: ${m.text()}`))
  page.on('pageerror', (e) => problems.add(`${name}: ${e}`))
  // three.js shows its renderer to whoever listens here, and the renderer is given scene and camera: the stage is the one that shifts its picture
  await page.addInitScript(() => {
    const w = window as any
    ;(w.__THREE_DEVTOOLS__ ??= new EventTarget()).addEventListener('observe', ({ detail: r }: any) => {
      if (!r.isWebGPURenderer) return
      const render = r.render.bind(r)
      r.render = (scene: any, camera: any) => (camera.view && (w.SEEN = { scene, camera }), render(scene, camera))
    })
  })
  // stairs are learnt on the way, so they cannot be asked for as one still moment: the clock of the page stops there instead
  if (held) await page.addInitScript((held) => {
    const w = window as any, next = requestAnimationFrame.bind(window)
    let first: number | undefined
    w.requestAnimationFrame = (act: (now: number) => void) => next((now) => {
      if (/^(up|down)$/.test(w.STATS?.state)) first ??= w.STATS.seconds
      if (first !== undefined && w.STATS.seconds >= first + held - 1e-6) w.HELD ??= now
      act(w.HELD ?? now)
    })
  }, held)
  await page.goto(`${server.resolvedUrls!.local[0]}demo?${query}`)
  await page.addStyleTag({ content: '#stage > :not(canvas, canvas + img), #sheet, #stage ~ * { display: none !important }' })
  await page.waitForFunction(`window.READY && window.PERSON && window.SEEN && (window.HELD || ${!held})`)
  if (turned) await page.evaluate((degrees) => void ((window as any).SEEN.scene.rotation.y = (degrees * Math.PI) / 180), turned)
  await page.waitForTimeout(1500)
  for (const [i, wide] of near.entries()) {
    // the same camera and light, and only a part of the picture, drawn larger
    if (wide) await page.evaluate((wide) => {
      const { scene, camera } = (window as any).SEEN, one = camera.position.clone(), soles: any[] = [], { x: left, y: top } = { x: camera.view?.offsetX ?? 0, y: camera.view?.offsetY ?? 0 }, w = innerWidth, h = innerHeight
      scene.updateMatrixWorld(true)
      const known = new Set()
      scene.traverse((o: any) => { if (o.isSkinnedMesh && !known.has(o.skeleton.bones[0])) { known.add(o.skeleton.bones[0]); soles.push(...o.skeleton.bones.filter((b: any) => /^(foot|ball)_/.test(b.name)).map((b: any) => one.setFromMatrixPosition(b.matrixWorld).clone())) } })
      // a foot in the air is not where the picture has to be
      const lowest = Math.min(...soles.map(({ y }) => y)), down = soles.filter(({ y }) => y < lowest + 0.25), at = one.clone().setScalar(0)
      for (const sole of down) at.addScaledVector(sole, 1 / down.length)
      const away = -at.clone().applyMatrix4(camera.matrixWorldInverse).z, larger = (w / wide) / ((camera.projectionMatrix.elements[5] * h) / 2 / away)
      at.project(camera)
      camera.setViewOffset(w * larger, h * larger, ((at.x + 1) / 2 * w + left) * larger - w / 2, ((1 - at.y) / 2 * h + top) * larger - h / 2, w, h)
    }, wide)
    const path = `${out}/${name}${wide && near.length > 1 ? '-feet' : ''}.png`
    if (i || wide) await page.waitForTimeout(500)
    await page.screenshot({ path })
    console.log(path)
  }
  await page.close()
}
try {
  // three pages at a time: more than that and a computer without a graphics card only takes turns
  const left = [...wanted]
  await Promise.all([0, 1, 2].map(async () => { for (let one = left.shift(); one; one = left.shift()) await shoot(one) }))
} finally {
  await browser.close()
  await server.close()
}
if (problems.size) console.log([...problems].slice(0, 20).join('\n'))
