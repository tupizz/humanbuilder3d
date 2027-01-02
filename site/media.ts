/**
 * node site/media.ts [cast|bones|people|reel|body|age|hair|skin|walk|look|feel|demo|options|examples ...] : makes the pictures and films of the site from living people, with the library as it is now.
 * `cast` is everybody the start can show, and the bones they form from; run it again when the cast, the light or the framing changes. Names after it, as in `cast hugo clara`, are the only ones it takes then. `bones` takes no pictures.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, type Page } from 'playwright'
import { createServer } from 'vite'
import { createPerson, describe, weightLimits } from '../src/index.ts'
import { CAST } from './home/cast.ts'
import { drawing } from './home/letters.ts'
import { FILMS, RANGES } from './home/posters.ts'
import { EXAMPLES } from './pages.ts'

const wanted = process.argv.slice(2), wants = (name: string) => !wanted.length || wanted.includes(name)
const out = join(import.meta.dirname, 'media')
mkdirSync(out, { recursive: true })
// it knows every package from the start, in a place of its own: one that is found later makes the page begin again in the middle of a picture
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error', cacheDir: join(import.meta.dirname, '../out/vite/media'), optimizeDeps: { entries: ['site/studio.html'], include: ['three', 'three/webgpu', 'three/tsl'] } })
await server.listen()
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
/** Pictures of people are taken this many times larger than they are kept: hair in front of a light word shows it through in points otherwise. */
const FINER = 2
const open = async (width: number, height: number, scale = 2): Promise<Page> => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale })
  page.on('pageerror', (e) => console.error('page:', e.message))
  await page.goto(new URL('/site/studio.html', server.resolvedUrls!.local[0]).href)
  await page.waitForFunction('window.STUDIO', undefined, { timeout: 60_000 })
  return page
}
/** What stands before the ground, cut out of it: what differs between a dark and a light ground is ground. */
async function cut(page: Page, few = false): Promise<Buffer> {
  const on = async (level: number) => {
    await page.evaluate(`STUDIO.ground(${level})`)
    await page.waitForTimeout(500)
    return (await page.screenshot()).toString('base64')
  }
  const dark = await on(0), light = await on(0.25)
  await page.evaluate('STUDIO.ground()')
  return Buffer.from(await page.evaluate(`STUDIO.cut(${JSON.stringify(dark)}, ${JSON.stringify(light)}, ${few})`) as string, 'base64')
}
/** `finer` times smaller than it was taken, with `edges` for the quality of what lets the ground through, and only the middle `wide` pixels of it. */
const webp = (name: string, png: Buffer, quality = 82, finer = 1, edges = 95, wide?: number) => {
  const dir = mkdtempSync(join(import.meta.dirname, '../out/media-')), from = join(dir, 'a.png')
  writeFileSync(from, png)
  // a PNG says its size in its first bytes
  const [width, height] = [16, 20].map((at) => png.readUInt32BE(at)), middle = wide ? ['-crop', (width - wide) / 2, 0, wide, height].map(String) : []
  const smaller = finer > 1 ? ['-resize', ...[wide ?? width, height].map((size) => String(Math.round(size / finer)))] : []
  execFileSync('cwebp', ['-quiet', '-q', String(quality), '-m', '6', ...middle, ...smaller, '-alpha_q', String(edges), '-alpha_filter', 'best', from, '-o', join(out, name)])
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
/** People before the large words of the start. The words lie behind them on the page, so the pictures have no ground. `[options, x, clothes, z, y]` for each person, then where the camera looks and from which side; `metres` in posters.ts says how much it shows. */
type Stand = [who: object, x: number, clothes?: object, z?: number, y?: number]
const DRESS = [['#f4efe4', '#3a4a3c'], ['#2340d9', '#2d2c33'], ['#d8433b', '#404a63'], ['#f4c93a', '#27324f'], ['#2f7d6d', '#28282e'], ['#20222b', '#c9b896'], ['#ff7d6b', '#20304a'], ['#5a35c9', '#c9b896'], ['#8fc7e8', '#2c2f45'], ['#e8e2d4', '#5a3a2e']].map(([shirt, trousers]) => ({ shirt, trousers }))
/** Where shoulders would touch, every second person stands a little behind. */
const row = (list: object[], apart: number, dress = 0): Stand[] => list.map((who, i) => [who, (i - (list.length - 1) / 2) * apart, DRESS[(i + dress) % DRESS.length], apart < 0.5 && i % 2 ? -0.24 : 0])
/** Some of a row, as they are dressed there, closer together: one behind the other by `depths`, as no sleeve goes into the next one then. */
const few = (list: Stand[], which: number[], apart: number, depths = [0], up = 0): Stand[] => which.map((k, i) => [list[k][0], (i - (which.length - 1) / 2) * apart, list[k][2], depths[i % depths.length], up])
const BODIES = [
  { seed: 1020, sex: 'female', age: 24, height: 1.55, weight: 50, origins: { eastAsia: 1 }, skin: { melanin: 0.2 }, hair: { style: 'bob', type: 'straight', color: 'black' } },
  { seed: 927, sex: 'male', age: 31, height: 1.9, weight: 86, origins: { africa: 1 }, skin: { melanin: 0.8 }, hair: { style: 'coilfade', type: 'coily', loss: 'none', beard: 'stubble' } },
  { seed: 947, sex: 'female', age: 66, height: 1.58, weight: 66, origins: { europe: 1 }, skin: { melanin: 0.08 }, hair: { style: 'pixie', type: 'wavy', color: 'gray' } },
  { seed: 1007, sex: 'male', age: 45, height: 1.78, weight: 112, origins: { westAsia: 1 }, skin: { melanin: 0.38 }, hair: { style: 'quiff', type: 'straight', color: 'darkbrown', loss: 'none', beard: 'stubble' } },
  { seed: 21, sex: 'female', age: 71, height: 1.4, weight: 44, origins: { americas: 1 }, skin: { melanin: 0.45 }, hair: { style: 'pixie', type: 'straight', color: 'gray' } },
  { seed: 1047, sex: 'male', age: 23, height: 2.08, weight: 98, origins: { africa: 1, europe: 1 }, skin: { melanin: 0.55 }, hair: { style: 'curlytop', type: 'curly', color: 'black', loss: 'none', beard: 'none' } },
  { seed: 980, sex: 'female', age: 35, height: 1.74, weight: 84, origins: { africa: 1 }, skin: { melanin: 0.75 }, hair: { style: 'afro', type: 'coily', color: 'black' } },
  { seed: 967, sex: 'male', age: 57, height: 1.7, weight: 72, origins: { eastAsia: 1 }, skin: { melanin: 0.28 }, hair: { style: 'sidepart', type: 'wavy', color: 'gray', loss: 'none', beard: 'none' } },
]
const AGES = row([18, 54, 90].map((age) => ({ seed: 980, sex: 'female', age, height: 1.72, weight: 68, origins: { africa: 1, europe: 1 }, skin: { melanin: 0.5 }, hair: { style: 'curlycrop', type: 'curly', color: age > 60 ? 'gray' : 'black' } })), 0.46).map(([who, x, , z]): Stand => [who, x, { shirt: '#f4c93a', trousers: '#27324f' }, z])
const CUTS = row([['long', 'straight', 'female', 0.12], ['crop', 'straight', 'male', 0.3], ['afro', 'coily', 'female', 0.8], ['sidepart', 'straight', 'male', 0.2], ['bob', 'straight', 'female', 0.25], ['curlytop', 'curly', 'male', 0.5], ['cornrows', 'coily', 'female', 0.7], ['quiff', 'wavy', 'male', 0.1], ['pixie', 'wavy', 'female', 0.35], ['coilfade', 'coily', 'male', 0.85]].map(([style, type, sex, melanin], i) => ({ seed: 60 + i, sex, age: 22 + i * 2, height: 1.72, skin: { melanin }, hair: { style, type, loss: 'none', beard: 'none' } })), 0.3)
const SKINS = row([[0.03, 'europe', 'sidepart', 'straight'], [0.2, 'eastAsia', 'bob', 'straight'], [0.42, 'americas', 'crop', 'straight'], [0.68, 'westAsia', 'pixie', 'wavy'], [0.95, 'africa', 'coilfade', 'coily']].map(([melanin, origin, style, type], i) => ({ seed: 80 + i, age: 30, height: 1.72, sex: i % 2 ? 'female' : 'male', skin: { melanin }, origins: { [origin]: 1 }, hair: { style, type, loss: 'none', beard: 'none' } })), 0.45, 1)
const POSTERS: Record<string, { people: Stand[]; /** those of them who stand on the narrower picture of a phone */ narrow: Stand[]; look: [number, number, number] | null; mood?: [string, number] }> = {
  body: { people: row(BODIES, 0.7), narrow: few(row(BODIES, 0.7), [6, 5, 4, 3], 0.57), look: [0, 1.04, 0] },
  age: { people: AGES, narrow: few(AGES, [0, 2], 0.42), look: null, mood: ['smile', 0.8] },
  hair: { people: CUTS, narrow: [...few(CUTS, [1, 3, 5, 7, 9], 0.215, [-0.8, -0.54], 0.3), ...few(CUTS, [0, 2, 4, 6, 8], 0.215, [-0.26, 0])], look: null, mood: ['smile', 0.7] },
  skin: { people: SKINS, narrow: few(SKINS, [0, 1, 2, 3, 4], 0.19, [-0.2, -0.5, 0, -0.5, -0.2]), look: null, mood: ['smile', 0.8] },
}
/** Without these a browser guesses how the colors are written, and the film does not match its first picture and the page around it. */
const COLOURS = 'setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=iec61966-2-1'
/** Seconds of each film, how tall its word is and where it begins, and the pixels that it has for one of the page it is filmed from. */
const FILM: Record<string, { seconds: number; tall: number; top: number; dense?: number; moods?: [string, number][] }> = {
  walk: { seconds: 6.6, tall: 0.62, top: 0.1 },
  look: { seconds: 6, tall: 0.5, top: 0.08, dense: 2 },
  feel: { seconds: 7.5, tall: 0.5, top: 0.08, dense: 2, moods: [['smile', 1], ['laugh', 0.9], ['doubt', 1], ['worry', 0.9], ['calm', 1]] },
}

try {
  // everybody of the start: whole and at rest for the moment before they come alive, and their face for the row
  if (wants('cast') || wants('bones')) {
    const figures = join(import.meta.dirname, 'home/figures.json'), bones = JSON.parse(readFileSync(figures, 'utf8')) as Record<string, object>
    const whole = await open(420, 800, 2 * FINER), face = await open(450, 260, FINER)
    const some = CAST.filter(({ id }) => wanted.includes(id))
    for (const [i, star] of CAST.entries()) {
      if (some.length && !some.includes(star)) continue
      const { id } = star
      bones[id] = await whole.evaluate(`STUDIO.star(${i})`) as object
      if (!wants('cast')) continue
      await whole.waitForTimeout(500)
      webp(`cast-${id}.webp`, await cut(whole, true), 60, 1680 / 660, 50)
      await face.evaluate(`STUDIO.face(${i})`)
      const small = await cut(face, true)
      webp(`face-${id}.webp`, small, 55, 2.5, 25)
      // a phone has eight of them beside each other, each without the shoulders
      webp(`face-${id}-narrow.webp`, small, 50, 2.5, 25, 450)
    }
    writeFileSync(figures, `${JSON.stringify(bones, null, 2)}\n`)
    await whole.close()
    await face.close()
  }
  // the picture of the README: rows of four, each in front of their own name
  if (wants('people')) {
    const page = await open(500, 640, 1.6 * FINER), rows: Buffer[] = [], across = CAST.length > 4 ? 4 : CAST.length
    for (let from = 0; from < CAST.length; from += across) {
      const row: Buffer[] = []
      for (const [i, { color, character }] of CAST.slice(from, from + across).entries()) {
        await page.evaluate(`STUDIO.portrait(${from + i}, ${JSON.stringify({ color, word: drawing(character.name!), tall: 0.52, top: 0.07 })})`)
        row.push(await page.screenshot())
      }
      rows.push(beside(row))
    }
    const dir = mkdtempSync(join(import.meta.dirname, '../out/media-')), from = join(dir, 'a.png')
    writeFileSync(from, stack(rows))
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', from, '-vf', `scale=iw/${FINER}:-1:flags=area`, '-q:v', '3', join(import.meta.dirname, '../docs/people.jpg')])
    rmSync(dir, { recursive: true })
    await page.close()
  }
  // the film of the README, small enough for GitHub to show it
  if (wants('reel')) {
    const page = await open(960, 540, FINER), dir = mkdtempSync(join(import.meta.dirname, '../out/media-')), FPS = 20, frames = Math.round(3 * 3.2 * FPS)
    await page.evaluate(`STUDIO.reel(${JSON.stringify(CAST.slice(0, 3).map(({ color, character }) => ({ color, word: drawing(character.name!), tall: 0.82, top: 0.09 })))})`)
    for (let i = 0; i < frames; i++) {
      await page.evaluate(`STUDIO.at(${(i * 1000) / FPS})`)
      writeFileSync(join(dir, `${String(i).padStart(4, '0')}-large.png`), await page.screenshot())
    }
    execFileSync('ffmpeg', ['-loglevel', 'error', '-i', join(dir, '%04d-large.png'), '-vf', `scale=iw/${FINER}:-1:flags=area`, '-start_number', '0', join(dir, '%04d.png')])
    // every picture is whole: the ones that only say what changed leave spots behind on clothes
    execFileSync('img2webp', ['-loop', '0', '-kmin', '0', '-kmax', '1', '-lossy', '-q', '80', '-m', '6', '-d', String(1000 / FPS), ...Array.from({ length: frames }, (_, i) => join(dir, `${String(i).padStart(4, '0')}.png`)), '-o', join(import.meta.dirname, '../docs/film.webp')])
    rmSync(dir, { recursive: true })
    await page.close()
  }
  if (wants('demo')) {
    // the demo frames its first person itself; the picture is what the tabs and the sheet of a phone leave free
    const FREE = { y: 58, height: 508 }, SHEET = 290, page = await browser.newPage({ viewport: { width: 457, height: FREE.y + FREE.height + SHEET } })
    await page.goto(new URL('/demo?view=person&t=0&ui=0', server.resolvedUrls!.local[0]).href)
    await page.waitForFunction('window.PERSON', undefined, { timeout: 60_000 })
    await page.evaluate(`PERSONVIEW.stage.cover(${SHEET}, ${FREE.y})`)
    await page.waitForTimeout(800)
    writeFileSync(join(import.meta.dirname, 'demo-figure.json'), `${JSON.stringify(await page.evaluate(`import('/site/bones.ts').then(({ bonesOf }) => bonesOf(PERSONVIEW.stage.scene, PERSONVIEW.stage.camera, document.querySelector('canvas'), ${JSON.stringify(FREE)}))`), null, 2)}\n`)
    await page.close()
  }
  for (const { id, narrow, ...wide } of RANGES) for (const [name, { size: [width, height], metres }] of [[id, wide], [`${id}-narrow`, narrow]] as const) if (wants(id) || wanted.includes(name)) {
    const page = await open(width / 2, height / 2, 2 * FINER), { people, narrow: some, look, mood } = POSTERS[id]
    await page.evaluate(`STUDIO.stand(${JSON.stringify(name === id ? people : some)}, ${JSON.stringify([look, metres, 0])}, ${JSON.stringify(mood)})`)
    await page.waitForTimeout(500)
    webp(`${name}.webp`, await cut(page), 76, FINER)
    await page.close()
  }
  for (const { id, color, size, ...told } of FILMS) for (const lang of ['en', 'pt'] as const) if (wants(id) || wanted.includes(`${id}-${lang}`)) {
    const { seconds, moods, dense = 1, ...place } = FILM[id], page = await open(size[0] / dense, size[1] / dense, dense * FINER), dir = mkdtempSync(join(import.meta.dirname, '../out/media-')), FPS = 30, frames = Math.round(seconds * FPS)
    page.on('console', (m) => m.type() === 'log' && console.log(m.text()))
    await page.evaluate(`STUDIO.film(${JSON.stringify(id)}, ${JSON.stringify({ color, word: drawing(told[lang].word), ...place })})`)
    if (moods) for (const [mood, amount] of moods) {
      // every mouth is fitted once before the film, and then again in a moment
      await page.evaluate(`STUDIO.feel('${mood}', ${amount})`)
      await page.waitForTimeout(1200)
    }
    // as whole as any other picture, and packed in a fraction of the time
    const quick = await page.context().newCDPSession(page)
    // every picture is asked for by its time, so the film is smooth however busy this computer is
    for (let i = 0; i < frames; i++) {
      if (moods && i % Math.round(frames / moods.length) === 0) {
        const [mood, amount] = moods[Math.min(moods.length - 1, Math.floor((i / frames) * moods.length))]
        await page.evaluate(`STUDIO.feel('${mood}', ${amount})`)
        await page.waitForTimeout(1200)
      }
      await page.evaluate(`STUDIO.at(${(i * 1000) / FPS})`)
      writeFileSync(join(dir, `${String(i).padStart(4, '0')}.png`), Buffer.from((await quick.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, clip: { x: 0, y: 0, width: size[0] / dense, height: size[1] / dense, scale: dense * FINER } })).data, 'base64'))
    }
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(dir, '%04d.png'), '-vf', `scale=iw/${FINER}:-1:flags=area:out_color_matrix=bt709:out_range=tv,${COLOURS}`, '-c:v', 'libx264', '-crf', dense > 1 ? '27' : '24', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(out, `${id}-${lang}.mp4`)])
    webp(`${id}-${lang}.webp`, readFileSync(join(dir, '0000.png')), 82, FINER)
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
  if (wants('examples')) for (const name of EXAMPLES.filter((name) => wanted.every((w) => w === 'examples') || wanted.includes(name))) {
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
        { find: /^humanbuilder3d\/builder$/, replacement: join(import.meta.dirname, '../src/builder/index.ts') },
        { find: /^humanbuilder3d$/, replacement: join(import.meta.dirname, '../src/index.ts') },
        ...(reacts ? [{ find: /^(react|react-dom|@react-three\/fiber)(\/.*)?$/, replacement: `${react}/node_modules/$1$2` }] : []),
      ], dedupe: ['three'] },
    })
    await own.listen()
    const page = await browser.newPage({ viewport: { width: 900, height: 600 }, deviceScaleFactor: 1.6 })
    page.on('pageerror', (e) => console.error(name, e.message))
    if (name === 'builder') {
      // it keeps its people to itself, and whoever it opens with only stands there
      await page.goto(own.resolvedUrls!.local[0])
      await page.locator('canvas[aria-busy=false]').waitFor({ timeout: 200_000 })
      await page.waitForTimeout(1500)
      webp(`example-${name}.webp`, await page.screenshot(), 80)
      await page.close()
      await own.close()
      continue
    }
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
