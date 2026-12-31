/** node tools/faces/sheets.ts [seed of the blind sheets] : lays the pictures of tools/faces/shots.ts side by side -> out/rest/*.png, and once more with the sides shuffled -> out/rest/blind/, whose key is out/rest/blind-key.json */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createRng } from '../../src/person/rng.ts'
import { CLAY, TWELVE, WORST, type Who } from './people.ts'

const FROM = 'out/rest/shots', OUT = 'out/rest', random = createRng(Number(process.argv[2] ?? 1), 'sides')
const file = (list: string, i: number, view: string, way: string) => `${FROM}/${list}-${String(i + 1).padStart(2, '0')}-${view}-${way}.png`
interface Cell { path: string; label: string }
mkdirSync(`${OUT}/blind`, { recursive: true })
const browser = await chromium.launch({ channel: 'chromium' })
async function contact(rows: Cell[][], width: number, path: string, title = '') {
  const page = await browser.newPage({ viewport: { width: rows[0].length * (width + 6) + 6, height: 200 } })
  await page.setContent(`<body style="margin:6px 0 0 6px;background:#fff;color:#222;font:15px sans-serif">${title && `<p style="margin:4px 2px 10px;font-size:19px">${title}</p>`}${rows.map((cells) => `<div style="display:flex;gap:6px;margin-bottom:8px">${cells.map((c) => `<figure style="margin:0;width:${width}px"><img width="${width}" style="display:block" src="data:image/png;base64,${readFileSync(c.path).toString('base64')}"><figcaption style="padding:3px 2px">${c.label}</figcaption></figure>`).join('')}</div>`).join('')}`)
  await page.waitForFunction('[...document.images].every((i) => i.complete)')
  await page.screenshot({ path, fullPage: true })
  await page.close()
  console.log(path)
}
const key: Record<string, { left: string; right: string }> = {}
try {
  for (const [list, who] of [['twelve', TWELVE], ['worst', WORST], ['clay', CLAY]] as [string, Who[]][]) for (const view of ['front', 'three', 'mouth', 'brow']) {
    if (!who.every((_, i) => ['before', 'after'].every((way) => existsSync(file(list, i, view, way))))) continue
    const rows: Cell[][] = []
    for (let from = 0; from < who.length; from += 3) rows.push([0, 1, 2].filter((k) => who[from + k]).flatMap((k) => ['before', 'after'].map((way) => ({ path: file(list, from + k, view, way), label: `${way}: ${who[from + k].name}` }))))
    await contact(rows, 320, `${OUT}/${list}-${view}.png`, 'Pairs of the same person: before on the left, after on the right')
    if (view === 'mouth' || view === 'brow' || list === 'clay') continue
    for (const [i, { name }] of who.entries()) {
      const [left, right] = random.next() < 0.5 ? ['before', 'after'] : ['after', 'before'], id = `${list}-${String(i + 1).padStart(2, '0')}-${view}`
      key[id] = { left, right }
      await contact([[{ path: file(list, i, view, left), label: 'left' }, { path: file(list, i, view, right), label: 'right' }]], 640, `${OUT}/blind/${id}.png`, name)
    }
  }
  writeFileSync(`${OUT}/blind-key.json`, `${JSON.stringify(key, null, 1)}\n`)
} finally { await browser.close() }
