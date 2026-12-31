import type { Browser, Page } from 'playwright'
import { readCharacter, type Character } from '../src/index.ts'
import type { Args } from './character.ts'
import { RequestError, filename, save } from './files.ts'
import type { Shot, View } from './scene.ts'

const ORIGIN = 'https://studio.invalid/'
const types = { html: 'text/html', js: 'text/javascript', json: 'application/json', bin: 'application/octet-stream' }

// Build from this checkout without loading a config or .env from the caller.
// The browser can only ask for these bytes. No listening socket or disk cache.
async function bundle() {
  const { build } = await import('vite')
  const result = await build({
    root: import.meta.dirname, configFile: false, envFile: false, publicDir: false, logLevel: 'silent',
    build: { target: 'es2023', write: false, assetsInlineLimit: 0 },
  })
  if (Array.isArray(result) || !('output' in result)) throw new Error('Expected one studio build.')
  const assets = new Map<string, { body: Buffer; contentType: string }>()
  for (const item of result.output) {
    const extension = item.fileName.split('.').pop() as keyof typeof types
    const body = Buffer.from(item.type === 'chunk' ? item.code : item.source)
    assets.set(ORIGIN + item.fileName, { body, contentType: types[extension] })
  }
  return assets
}

let browser: Browser | undefined, page: Page | undefined
let assets: Awaited<ReturnType<typeof bundle>> | undefined
async function studio() {
  if (page && !page.isClosed() && browser?.isConnected()) return page
  await close()
  try {
    const { chromium } = await import('playwright')
    browser = await chromium.launch({
      headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])],
    })
  } catch {
    throw new RequestError('Cannot start the browser. In the humanbuilder3d checkout run npm ci --ignore-scripts and npx playwright install chromium. On Linux check the Chromium system libraries.')
  }
  assets ??= await bundle()
  const context = await browser.newContext({ offline: true, serviceWorkers: 'block', viewport: { width: 640, height: 864 } })
  await context.route('**/*', (route) => {
    const asset = assets!.get(route.request().url())
    return asset ? route.fulfill(asset) : route.abort()
  })
  page = await context.newPage()
  await page.goto(ORIGIN + 'index.html')
  await page.waitForFunction(() => typeof window.take === 'function')
  return page
}

export async function close() {
  const had = browser
  page = browser = undefined
  await had?.close().catch(() => {})
}

async function photos(shots: Shot[]) {
  const camera = await studio(), images: Buffer[] = []
  for (const shot of shots) {
    await camera.evaluate((input) => window.take(input), shot)
    images.push(await camera.screenshot({ type: 'png' }))
  }
  return images
}

export const views: View[] = ['face', 'body', 'back', 'pose']
export async function capture(character: Character, args: Args, play: boolean) {
  const view = play ? 'pose' : args.view === undefined ? 'body' : args.view
  if (!views.includes(view as View)) throw new RequestError('view takes ' + views.join(', ') + '.')
  if (view === 'pose') {
    if (args.move !== undefined) character = readCharacter({ ...character, move: args.move })
    if (!character.move) throw new RequestError('Give a move from options or set one with change first.')
  } else {
    if (args.move !== undefined || args.seconds !== undefined) throw new RequestError('Use view "pose" for a move or a time in seconds.')
    character = { ...character, move: undefined }
  }
  const frames = args.frames === undefined ? 4 : args.frames, seconds = args.seconds === undefined ? 1.2 : args.seconds
  if (typeof frames !== 'number' || !Number.isInteger(frames) || frames < 2 || frames > 6) throw new RequestError('frames takes an integer from 2 to 6.')
  if (typeof seconds !== 'number' || !(seconds >= 0 && seconds <= 4)) throw new RequestError('seconds takes a number from 0 to 4.')
  const file = args.file === undefined ? undefined : await filename(args.file, 'png')
  // The name is never needed by the renderer.
  const times = play ? Array.from({ length: frames }, (_, i) => 0.3 * (i + 1)) : [view === 'pose' ? seconds : 0]
  const shots = times.map((time) => ({ character: { ...character, name: undefined }, view: view as View, seconds: time }))
  let timer: NodeJS.Timeout | undefined
  const deadline = new Promise<never>((_, reject) => { timer = setTimeout(reject, 90_000) })
  let images: Buffer[]
  try {
    images = await Promise.race([photos(shots), deadline])
  } catch (why) {
    await close()
    if (why instanceof RequestError) throw why
    throw new RequestError('The browser could not finish the photo. Check WebGL 2 and retry. The next call starts a fresh browser.')
  } finally {
    clearTimeout(timer)
  }
  if (file) await save(file, images[0])
  return { content: images.map((image) => ({ type: 'image' as const, mimeType: 'image/png', data: image.toString('base64') })) }
}
