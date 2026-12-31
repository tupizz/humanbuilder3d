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
async function studio(signal: AbortSignal) {
  if (page && !page.isClosed() && browser?.isConnected()) return page
  await close()
  signal.throwIfAborted()
  try {
    const { chromium } = await import('playwright')
    browser = await chromium.launch({
      headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])],
    })
  } catch {
    throw new RequestError('Cannot start the browser. In the humanbuilder3d checkout run npm ci --ignore-scripts and npx playwright install chromium. On Linux check the Chromium system libraries.')
  }
  // Stdio can close before launch resolves, when there was no browser to close yet.
  signal.throwIfAborted()
  try { assets ??= await bundle() } catch {
    throw new RequestError('Cannot build the studio from this checkout. Run npm ci --ignore-scripts in its root.')
  }
  signal.throwIfAborted()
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

async function photos(shots: Shot[], signal: AbortSignal) {
  const camera = await studio(signal), images: Buffer[] = []
  for (const shot of shots) {
    signal.throwIfAborted()
    await camera.evaluate((input) => window.take(input), shot)
    images.push(await camera.screenshot({ type: 'png' }))
  }
  return images
}

export const views: View[] = ['face', 'body', 'back', 'pose']
export async function capture(character: Character, args: Args, play: boolean, request: AbortSignal) {
  const view = play ? 'pose' : args.view === undefined ? 'body' : args.view
  if (!views.includes(view as View)) throw new RequestError('view takes ' + views.join(', ') + '.')
  if (view === 'pose') {
    if (args.move !== undefined) character = readCharacter({ ...character, move: args.move })
    if (!character.move) throw new RequestError('Give a move from options or set one with change first.')
  } else {
    if (args.move !== undefined || args.seconds !== undefined) throw new RequestError('Use view "pose" for a move or a time in seconds.')
    character = { ...character, move: undefined }
  }
  const frames = args.frames === undefined ? 4 : args.frames
  // A run starts with about three seconds of walking.
  const start = character.move?.name === 'run' ? 3.4 : play ? 0.3 : 1.2
  const seconds = args.seconds === undefined ? start : args.seconds
  if (typeof frames !== 'number' || !Number.isInteger(frames) || frames < 2 || frames > 6) throw new RequestError('frames takes an integer from 2 to 6.')
  if (typeof seconds !== 'number' || !(seconds >= 0 && seconds <= 4)) throw new RequestError('seconds takes a number from 0 to 4.')
  const file = args.file === undefined ? undefined : await filename(args.file, 'png')
  const times = play ? Array.from({ length: frames }, (_, i) => start + 0.3 * i) : [view === 'pose' ? seconds : 0]
  const waitForEyes = !play && args.seconds === undefined
  // The name is never needed by the renderer.
  const shots = times.map((time) => ({ character: { ...character, name: undefined }, view: view as View, seconds: time, waitForEyes }))
  const signal = AbortSignal.any([request, AbortSignal.timeout(90_000)])
  const cancel = () => void close()
  signal.throwIfAborted()
  signal.addEventListener('abort', cancel, { once: true })
  let images: Buffer[]
  try {
    images = await photos(shots, signal)
    signal.throwIfAborted()
  } catch (why) {
    await close()
    if (why instanceof RequestError) throw why
    throw new RequestError('The browser could not finish the photo. Check WebGL 2 and retry. The next call starts a fresh browser.')
  } finally {
    signal.removeEventListener('abort', cancel)
  }
  if (file) await save(file, images[0])
  return { content: images.map((image) => ({ type: 'image' as const, mimeType: 'image/png', data: image.toString('base64') })) }
}
