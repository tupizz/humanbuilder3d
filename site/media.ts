/**
 * node site/media.ts [first|bodies|...] : makes the pictures and films of the site from living people, with the library as it is now.
 * `first` is the person the start opens with and the bones they form from; run it again when that person, the light or the framing changes.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, type Page } from 'playwright'
import { createServer } from 'vite'
import { createPerson, describe, weightLimits } from '../src/index.ts'

const wanted = process.argv.slice(2), wants = (name: string) => !wanted.length || wanted.includes(name)
const out = join(import.meta.dirname, 'media')
mkdirSync(out, { recursive: true })
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
const open = async (width: number, height: number, scale = 2): Promise<Page> => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale })
  page.on('pageerror', (e) => console.error('page:', e.message))
  await page.goto(new URL('/site/studio.html', server.resolvedUrls!.local[0]).href)
  await page.waitForFunction('window.STUDIO', undefined, { timeout: 60_000 })
  return page
}
/** What stands before the ground, cut out of it: what differs between a dark and a light ground is ground. */
async function cut(page: Page): Promise<Buffer> {
  const on = async (level: number) => {
    await page.evaluate(`STUDIO.ground(${level})`)
    await page.waitForTimeout(500)
    return (await page.screenshot()).toString('base64')
  }
  const dark = await on(0), light = await on(0.25)
  await page.evaluate('STUDIO.ground()')
  return Buffer.from(await page.evaluate(`STUDIO.cut(${JSON.stringify(dark)}, ${JSON.stringify(light)})`) as string, 'base64')
}
const webp = (name: string, png: Buffer, quality = 82) => {
  const dir = mkdtempSync(join(import.meta.dirname, '../out/media-')), from = join(dir, 'a.png')
  writeFileSync(from, png)
  execFileSync('cwebp', ['-quiet', '-q', String(quality), '-m', '6', '-alpha_q', '60', from, '-o', join(out, name)])
  rmSync(dir, { recursive: true })
}
/** Pictures of one width, one under the other. */
function stack(rows: Buffer[]): Buffer {
  if (rows.length === 1) return rows[0]
  const dir = mkdtempSync(join(import.meta.dirname, '../out/media-')), files = rows.map((row, i) => { const file = join(dir, `${i}.png`); writeFileSync(file, row); return file })
  const whole = execFileSync('ffmpeg', ['-loglevel', 'error', ...files.flatMap((f) => ['-i', f]), '-filter_complex', `vstack=inputs=${rows.length}`, '-f', 'image2pipe', '-c:v', 'png', '-'], { maxBuffer: 1e8 })
  rmSync(dir, { recursive: true })
  return whole
}
/** Pictures of one height, one beside the other, with thin lines over all of them: `[x, y, width, height]` in pixels. */
function beside(columns: Buffer[], lines: number[][] = []): Buffer {
  const dir = mkdtempSync(join(import.meta.dirname, '../out/media-')), files = columns.map((column, i) => { const file = join(dir, `${i}.png`); writeFileSync(file, column); return file })
  const draw = lines.map((l) => `,drawbox=${l.map(Math.round).join(':')}:white@0.75:fill`).join('')
  const whole = execFileSync('ffmpeg', ['-loglevel', 'error', ...files.flatMap((f) => ['-i', f]), '-filter_complex', `hstack=inputs=${columns.length}${draw}`, '-f', 'image2pipe', '-c:v', 'png', '-'], { maxBuffer: 1e8 })
  rmSync(dir, { recursive: true })
  return whole
}
interface Near { bone: string; move: [number, number, number]; /** metres of the world in the picture, from top to bottom */ height: number; side: number; /** height of the picture on the page */ tall: number; hold?: boolean; who?: object; ends?: unknown[]; /** the low end is measured here and drawn on both */ line?: { bone: string; down: number; across?: boolean } }
/** What changes little or in a small place: each end is photographed alone, from the same distance. */
const NEAR: Record<string, Near> = {
  'proportions.hands': { bone: 'hand_l', move: [0, -0.085, 0.01], height: 0.29, side: 90, tall: 170 },
  'proportions.feet': { bone: 'foot_l', move: [0, 0, 0.055], height: 0.36, side: 90, tall: 170 },
  'proportions.shoulders': { bone: 'spine_03', move: [0, 0.02, 0], height: 0.66, side: 0, tall: 190, line: { bone: 'upperarm_l', down: 0.05, across: true } },
  'proportions.hips': { bone: 'pelvis', move: [0, -0.02, 0], height: 0.66, side: 0, tall: 190, line: { bone: 'thigh_l', down: 0, across: true } },
  'proportions.arms': { bone: 'pelvis', move: [0, 0.03, 0], height: 1.08, side: 0, tall: 240, line: { bone: 'middle_03_l', down: 0.025 } },
  'proportions.neck': { bone: 'neck_01', move: [0, 0.05, 0.03], height: 0.34, side: 20, tall: 170, hold: true },
}
/** Metres from where somebody walks to at which they are photographed: in the middle of a step, and of the picture. */
const STEP = 0.5
/** `[options, x, facing]` for each person, then where the camera looks. */
const SCENES: Record<string, { size: [number, number]; people: unknown[]; look: [number[], number, number] }> = {
  bodies: {
    size: [1440, 720],
    people: [
      [{ seed: 21, sex: 'female', height: 1.52, weight: 47, age: 71 }, -1.65],
      [{ seed: 15, sex: 'male', height: 1.93, weight: 84, age: 27 }, -0.85],
      [{ seed: 7, sex: 'female', height: 1.68, weight: 64 }, 0],
      [{ seed: 33, sex: 'male', height: 1.74, weight: 118, age: 45 }, 0.9],
      [{ seed: 5, sex: 'female', height: 1.8, weight: 72, age: 22 }, 1.75],
    ],
    look: [[0, 0.98, 0], 2.25, 0],
  },
  clothes: {
    size: [1440, 720],
    people: [['#7a2e2e', '#2c2c30'], ['#d9d2c3', '#3b4a5c'], ['#2f4a3c', '#b9a88a'], ['#31415e', '#22211f']].map(([shirt, trousers], i) => [{ seed: 40 + i * 3, hair: { style: ['bob', 'crop', 'afro', 'sidepart'][i] }, sex: i % 2 ? 'male' : 'female' }, -1.05 + i * 0.7, { shirt, trousers }]),
    look: [[0, 1.12, 0], 1.45, 0],
  },
}
const FACES = [
  { seed: 7, sex: 'female', height: 1.68, weight: 64 }, { seed: 118, sex: 'male', age: 68, origins: { africa: 1 }, hair: { style: 'coils', type: 'coily', color: 'gray' } }, { seed: 52, sex: 'female', age: 24, origins: { eastAsia: 1 }, hair: { style: 'bob', type: 'straight' } }, { seed: 91, sex: 'male', age: 36, origins: { americas: 1, europe: 1 }, hair: { style: 'curlytop', type: 'curly' } },
]
const AGES = [22, 45, 75].map((age) => ({ seed: 7, sex: 'female', height: 1.68, weight: 64, age, hair: { style: 'bob', type: 'straight' } }))
const SKINS = [[0.03, 'europe', 'sidepart', 'straight'], [0.2, 'eastAsia', 'bob', 'straight'], [0.42, 'americas', 'crop', 'straight'], [0.68, 'westAsia', 'pixie', 'wavy'], [0.95, 'africa', 'coilfade', 'coily']].map(([melanin, origin, style, type], i) => ({ seed: 80 + i, age: 30, sex: i % 2 ? 'female' : 'male', skin: { melanin }, origins: { [origin]: 1 }, hair: { style, type } }))
const TYPE: Record<string, string> = { long: 'straight', crop: 'straight', sidepart: 'straight', quiff: 'wavy', curlytop: 'curly', pixie: 'straight', curlycrop: 'curly', afro: 'coily', bob: 'straight', cornrows: 'coily' }
const HAIR = ['long', 'crop', 'sidepart', 'quiff', 'curlytop', 'pixie', 'curlycrop', 'afro', 'bob', 'cornrows']

/** Who may stand on the start: three of each kind to choose from, drawn into out/cover and never into the site. */
const COVER = ([
  ['female', 28, 'bob', 'straight', { eastAsia: 1 }, 0.3], ['male', 34, 'curlytop', 'curly', { africa: 1, europe: 1 }, 0.62], ['female', 61, 'pixie', 'wavy', { europe: 1 }, 0.06],
  ['male', 42, 'sidepart', 'straight', { westAsia: 1 }, 0.38], ['female', 24, 'afro', 'coily', { africa: 1 }, 0.92], ['male', 53, 'crop', 'straight', { americas: 1 }, 0.5],
] as const).flatMap(([sex, age, style, type, origins, melanin], kind) => [0, 1, 2].map((n) => ({ seed: 300 + kind * 10 + n, sex, age, origins, skin: { melanin }, hair: { style, type } })))

try {
  if (wanted.includes('cover')) {
    const dir = join(import.meta.dirname, '../out/cover'), page = await open(480, 600)
    mkdirSync(dir, { recursive: true })
    for (const who of COVER) {
      await page.evaluate(`STUDIO.head(${JSON.stringify(who)}, 18, 0.68)`)
      for (const whole of [false, true]) {
        await page.evaluate(`STUDIO.view(${whole})`)
        await page.waitForTimeout(900)
        await page.screenshot({ path: join(dir, `${who.seed}-${whole ? 'whole' : 'chest'}.png`) })
      }
    }
    writeFileSync(join(dir, 'people.json'), JSON.stringify(COVER, null, 1))
    await page.close()
  }
  if (wants('first')) {
    const page = await open(600, 660)
    const figure = await page.evaluate('STUDIO.first()') as object
    await page.waitForTimeout(800)
    webp('first.webp', await cut(page), 90)
    if (process.argv.includes('others')) for (const seed of [12, 21, 33, 5, 118, 52]) {
      await page.evaluate(`STUDIO.other(${seed})`)
      await page.waitForTimeout(900)
      webp(`other-${seed}.webp`, await cut(page), 60)
    }
    writeFileSync(join(import.meta.dirname, 'home/figure.json'), `${JSON.stringify(figure, null, 2)}\n`)
    await page.close()
  }
  if (wants('demo')) {
    // the demo frames its first person itself; the picture is what the tabs and the sheet of a phone leave free, as in tools/first.ts
    const FREE = { y: 58, height: 508 }, SHEET = 290, page = await browser.newPage({ viewport: { width: 457, height: FREE.y + FREE.height + SHEET } })
    await page.goto(new URL('/demo?view=person&t=0&ui=0', server.resolvedUrls!.local[0]).href)
    await page.waitForFunction('window.PERSON', undefined, { timeout: 60_000 })
    await page.evaluate(`PERSONVIEW.stage.cover(${SHEET}, ${FREE.y})`)
    await page.waitForTimeout(800)
    writeFileSync(join(import.meta.dirname, 'demo-figure.json'), `${JSON.stringify(await page.evaluate(`import('/site/bones.ts').then(({ bonesOf }) => bonesOf(PERSONVIEW.stage.scene, PERSONVIEW.stage.camera, document.querySelector('canvas'), ${JSON.stringify(FREE)}))`), null, 2)}\n`)
    await page.close()
  }
  for (const [name, { size, people, look }] of Object.entries(SCENES)) if (wants(name)) {
    const page = await open(...size)
    await page.evaluate(`STUDIO.stand(${JSON.stringify(people)}, ${JSON.stringify(look)})`)
    await page.waitForTimeout(2500)
    webp(`${name}.webp`, await page.screenshot())
    await page.close()
  }
  for (const [name, list, names] of [['face', FACES, [1, 2, 3, 4]], ['age', AGES, [22, 45, 75]], ['skin', SKINS, [1, 2, 3, 4, 5]], ['hair', HAIR.map((style, i) => ({ seed: 60 + i, hair: { style, type: TYPE[style] }, age: 22 + i * 2 })), HAIR]] as const) if (wants(name)) {
    const page = await open(480, 600)
    for (const [i, who] of list.entries()) {
      await page.evaluate(`STUDIO.head(${JSON.stringify(who)}, ${name === 'hair' ? 34 : 18}, ${name === 'hair' ? 0.42 : 0.36})`)
      await page.waitForTimeout(1500)
      webp(`${name}-${names[i]}.webp`, await page.screenshot(), 80)
    }
    await page.close()
  }
  for (const [name, size, seconds] of [['walk', [960, 720], 4], ['look', [720, 720], 6]] as const) if (wants(name)) {
    const page = await open(size[0], size[1], 1.5), dir = mkdtempSync(join(import.meta.dirname, '../out/media-')), FPS = 30
    await page.evaluate(`STUDIO.film(${JSON.stringify(name)})`)
    // every picture is asked for by its time, so the film is smooth however busy this computer is
    for (let i = 0; i < seconds * FPS; i++) {
      await page.evaluate(`STUDIO.at(${(i * 1000) / FPS})`)
      writeFileSync(join(dir, `${String(i).padStart(4, '0')}.png`), await page.screenshot())
    }
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(dir, '%04d.png'), '-c:v', 'libx264', '-crf', '25', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', join(out, `${name}.mp4`)])
    webp(`${name}.webp`, execFileSync('cat', [join(dir, '0000.png')], { maxBuffer: 1e8 }))
    rmSync(dir, { recursive: true })
    await page.close()
  }
  // one person at both ends of every option, or with every value of it, side by side
  if (wants('options') || wanted.some((w) => w.startsWith('option-'))) {
    const asked = (name: string) => wants('options') || wanted.includes(`option-${name}`)
    const base = { seed: 7, sex: 'female', age: 34, height: 1.68, hair: { style: 'pixie' } } as const, man = { seed: 12, sex: 'male', age: 34, hair: { style: 'crop' } } as const
    const HEAD = /^(age|proportions\.(head|neck)|skin|origins|hair)/
    for (const { name, female, values } of describe().person as { name: string; female?: [number, number]; values?: string[] }[]) {
      // freckles are not drawn yet, and nobody sees the tan or the place of the fat in a picture, nor what an origin does by one person
      if (name === 'seed' || name === 'hair.style' || name === 'skin.freckles' || name === 'skin.tan' || name === 'fatPattern' || name.startsWith('origins.') || !asked(name)) continue
      const [low, high] = weightLimits(createPerson(base)), ends: unknown[] = name === 'weight' ? [Math.ceil(low), Math.floor(high)] : (name === 'skin.blood' ? [0.3, 0.7] : values ?? female ?? [0, 1])
      const people = ends.map((value) => {
        const [part, inner] = name.split('.'), who: Record<string, unknown> = { ...(name === 'hair.beard' || name === 'hair.loss' ? man : base), ...NEAR[name]?.who }
        // a style of its own would decide the length
        if (name === 'hair.length') who.hair = { length: value }
        else if (name === 'hair.color' || name === 'hair.beard' || name === 'hair.loss') who.hair = { ...(who.hair as object), [inner]: value }
        else who[part] = inner ? { ...(who[part] as object), [inner]: value } : value
        return who
      })
      const near = NEAR[name]
      if (near) {
        const page = await open(170, near.tall), ends: Buffer[] = [], lines: number[][] = []
        for (const [i, who] of people.entries()) {
          const [row] = await page.evaluate<number[]>(`STUDIO.part(${JSON.stringify(who)}, ${JSON.stringify({ ...near, hold: near.hold && i > 0, marks: near.line ? [near.line.bone] : [] })})`)
          await page.waitForTimeout(1200)
          ends.push(await page.screenshot())
          if (i || !near.line) continue
          const at = row + near.line.down / near.height, high = near.tall * 2
          if (!near.line.across) lines.push([0, at * high, 680, 2])
          else for (const x of await page.evaluate<number[]>(`STUDIO.ends(${JSON.stringify((await cut(page)).toString('base64'))}, ${at})`)) for (const from of [0, 340]) lines.push([from + x * 340, (at - 0.1) * high, 2, 0.2 * high])
        }
        webp(`option-${name}.webp`, beside(ends, lines), 82)
        await page.close()
        continue
      }
      // every picture is 340 wide on the page: more than two people stand in rows, each row photographed alone so that it is centred
      const head = HEAD.test(name), apart = head ? 0.27 : 0.86, columns = people.length === 4 ? 2 : Math.min(people.length, 3), width = columns * 170
      const page = await open(width, head ? 225 : 330, 680 / width), rows: Buffer[] = []
      for (let from = 0; from < people.length; from += columns) {
        const row = people.slice(from, from + columns)
        await page.evaluate(`STUDIO.stand(${JSON.stringify(row.map((who, i) => [who, (i - (row.length - 1) / 2) * apart]))}, ${JSON.stringify(head ? [null, 0.36, 0] : name === 'height' ? [[0, 0.95, 0], 2.2, 0] : [[0, 0.83, 0], 1.9, 0])})`)
        await page.waitForTimeout(1200)
        rows.push(await page.screenshot())
      }
      webp(`option-${name}.webp`, stack(rows), 78)
      await page.close()
    }
  }
  // the examples as they are, with the library of this checkout; REACT is a folder where react-three-fiber was installed, for the one that uses it
  if (wants('examples')) for (const name of ['vite', 'own-lights', 'react-three-fiber', 'next', 'html'].filter((name) => wanted.every((w) => w === 'examples') || wanted.includes(name))) {
    const react = process.env.REACT, reacts = name === 'react-three-fiber' || name === 'next', root = name === 'next' ? join(import.meta.dirname, '../out/next-picture') : join(import.meta.dirname, '../examples', name)
    if (reacts && !react) continue
    if (name === 'next') {
      // its scene in an empty page, which is what Next.js gives it
      mkdirSync(root, { recursive: true })
      writeFileSync(join(root, 'index.html'), `<!doctype html><body style="margin:0"><div id="root"></div><script type="module">import { createElement } from 'react'; import { createRoot } from 'react-dom/client'; import Scene from '/@fs${join(import.meta.dirname, '../examples/next/app/scene.tsx')}'; createRoot(document.querySelector('#root')).render(createElement(Scene))</script>`)
    }
    const own = await createServer({
      root, configFile: false, logLevel: 'error', cacheDir: join(import.meta.dirname, '../out/vite', name), server: { port: 0, host: '127.0.0.1', fs: { strict: false } },
      resolve: { alias: [
        { find: /^humanbuilder3d\/early$/, replacement: join(import.meta.dirname, '../src/early.ts') },
        { find: /^humanbuilder3d\/three$/, replacement: join(import.meta.dirname, 'seen.ts') },
        ...(reacts ? [{ find: /^(react|react-dom|@react-three\/fiber)(\/.*)?$/, replacement: `${react}/node_modules/$1$2` }] : []),
      ], dedupe: ['three'] },
    })
    await own.listen()
    const page = await browser.newPage({ viewport: { width: 900, height: 600 }, deviceScaleFactor: 1.6 })
    page.on('pageerror', (e) => console.error(name, e.message))
    // the time of the page goes on by a sixtieth of a second a picture, however long a picture takes, and stops for good at the moment chosen
    await page.addInitScript(({ people, to, left, walks }) => {
      const page = window as unknown as { PEOPLE?: { humans: Map<string, { at: number[]; speed: number }> }; HELD?: boolean }, next = requestAnimationFrame.bind(window)
      let now = 0, last = 0
      const there = () => {
        const all = [...page.PEOPLE?.humans.values() ?? []]
        return all.length === people && all.some(({ at, speed }) => Math.hypot(at[0] - to[0], at[2] - to[1]) < left && (walks || speed < 0.01))
      }
      window.requestAnimationFrame = (draw) => next((real) => {
        if (real !== last) {
          last = real
          page.HELD ||= there()
          if (!page.HELD) now += 1000 / 60
        }
        draw(now)
      })
    }, name === 'own-lights' || name === 'react-three-fiber' ? { people: 2, to: [-0.2, 0.6], left: 0.45, walks: false } : { people: 1, to: [0.4, 0.2], left: STEP, walks: true })
    await page.goto(own.resolvedUrls!.local[0])
    await page.waitForFunction('window.HELD', undefined, { timeout: 200_000 })
    await page.waitForTimeout(500)
    webp(`example-${name}.webp`, await page.screenshot(), 80)
    await page.close()
    await own.close()
  }
} finally {
  await browser.close()
  await server.close()
}
