/**
 * The profiles of tools/skin/shade.ts as a picture and as numbers: how much light the skin gives back on both sides of the edge of the shade, before and after.
 *   node tools/skin/chart.ts <folder before> <folder after> <picture.png> [melanin]
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

type Light = [number, number, number]
interface Profile { melanin: number; place: string; shadow: number; points: { mm: number; past: number; light: Light }[] }
const [before, after, picture, melanin = '0.35'] = process.argv.slice(2)
const read = (folder: string) => readdirSync(folder).filter((f) => /^profile-\d+\.json$/.test(f)).flatMap((f) => JSON.parse(readFileSync(join(folder, f), 'utf8')) as Profile[])
const sides = [['Before', read(before)], ['After', read(after)]] as const, PLACES = ['forehead', 'cheek', 'wing'], NAMES: Record<string, string> = { forehead: 'Forehead', cheek: 'Cheek', wing: 'Wing of the nose' }

/** The places of the skin in order of how far past the edge they face, as the mean of what is within a degree and a half. */
function even(points: Profile['points']) {
  const out: { past: number; light: Light; mm: number }[] = []
  for (let past = -14; past <= 26; past++) {
    const near = points.filter((p) => Math.abs(p.past - past) <= 1.5)
    if (near.length) out.push({ past, mm: near.reduce((s, p) => s + p.mm, 0) / near.length, light: [0, 1, 2].map((k) => near.reduce((s, p) => s + p.light[k], 0) / near.length) as Light })
  }
  return out
}
const at = (line: ReturnType<typeof even>, past: number) => line.find((p) => p.past === past)?.light
/** How far past the edge red is still more than one part in a hundred of what it is with the lamp straight ahead, degrees and millimetres. */
function wide(points: Profile['points']) {
  const line = even(points).filter((p) => p.past >= 0), last = line.findIndex((p) => p.light[0] < 0.01), i = last < 0 ? line.length - 1 : last
  return line.length ? { degrees: line[i].past, mm: Math.abs(line[i].mm - line[0].mm), open: last < 0 } : { degrees: NaN, mm: NaN, open: true }
}
const rows = sides.flatMap(([side, all]) => all.filter((p) => !p.shadow).map((p) => {
  const edge = at(even(p.points), 0) ?? [NaN, NaN, NaN], w = wide(p.points)
  return { side, melanin: p.melanin, place: p.place, red: +edge[0].toFixed(3), green: +edge[1].toFixed(3), blue: +edge[2].toFixed(3), 'red to green': +(edge[0] / edge[1]).toFixed(1), 'red over 1 %, degrees': `${w.open ? '>' : ''}${w.degrees}`, 'red over 1 %, mm': w.mm.toFixed(1) }
}))
console.table(rows.sort((a, b) => a.melanin - b.melanin || PLACES.indexOf(a.place) - PLACES.indexOf(b.place)))

const W = 300, H = 210, GAP = 34, LEFT = 74, TOP = 78, FROM = -14, TO = 26, MOST = 0.3
const COLOURS = [['Red light', '#ec4647'], ['Green light', '#008a17'], ['Blue light', '#257de0']]
const x = (past: number) => ((past - FROM) / (TO - FROM)) * W, y = (light: number) => H - (Math.min(MOST, Math.max(0, light)) / MOST) * H
const path = (points: [number, number][]) => points.map(([a, b], i) => `${i ? 'L' : 'M'}${x(a).toFixed(1)} ${y(b).toFixed(1)}`).join('')
const panels = sides.flatMap(([side, all], r) => PLACES.map((place, c) => {
  const profile = all.find((p) => p.place === place && p.melanin === +melanin && !p.shadow), line = profile ? even(profile.points) : [], edge = at(line, 0)
  return `<g transform="translate(${LEFT + c * (W + GAP)} ${TOP + r * (H + 74)})">
    <text y="-12" font-size="15" font-weight="600" fill="#191919">${NAMES[place]}, ${side.toLowerCase()}</text>
    ${[0, 0.1, 0.2, 0.3].map((v) => `<line x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#e6e6e6"/>${c ? '' : `<text x="-8" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="#666">${v * 100} %</text>`}`).join('')}
    <line x1="${x(0)}" x2="${x(0)}" y2="${H}" stroke="#b5b5b5"/>
    ${[-10, 0, 10, 20].map((v) => `<text x="${x(v)}" y="${H + 18}" text-anchor="middle" font-size="12" fill="#666">${v}°</text>`).join('')}
    <path d="${path(Array.from({ length: TO - FROM + 1 }, (_, i) => [FROM + i, Math.max(0, -Math.sin(((FROM + i) * Math.PI) / 180))]))}" fill="none" stroke="#9c9c9c" stroke-width="1.5" stroke-dasharray="3 3"/>
    ${[2, 1, 0].map((k) => `<path d="${path(line.map((p) => [p.past, p.light[k]]))}" fill="none" stroke="${COLOURS[k][1]}" stroke-width="2" stroke-linejoin="round"/>`).join('')}
    ${edge ? `<text x="${W - 4}" y="18" text-anchor="end" font-size="13" fill="#666">at the edge ${edge.map((v) => (100 * v).toFixed(1)).join(' / ')} %</text>` : ''}
  </g>`
}))
const width = LEFT + 3 * W + 2 * GAP + 24, height = TOP + 2 * H + 74 + 58
const key = [...COLOURS.map(([name, colour]) => [name, `stroke="${colour}" stroke-width="2"`]), ['Matt surface, no spread', 'stroke="#9c9c9c" stroke-width="1.5" stroke-dasharray="3 3"']]
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" font-family="Inter, Helvetica, Arial, sans-serif"><rect width="100%" height="100%" fill="#fff"/>
  ${key.map(([name, stroke], i) => `<g transform="translate(${LEFT + i * 130} 28)"><line x2="22" ${stroke}/><text x="28" y="4" font-size="13" fill="#191919">${name}</text></g>`).join('')}
  ${panels.join('')}
  <text x="${LEFT + (3 * W + 2 * GAP) / 2}" y="${height - 14}" text-anchor="middle" font-size="13" fill="#666">Degrees past the edge of the shade. Light that comes back, against the same skin with the lamp straight ahead. Melanin ${melanin}.</text></svg>`
const browser = await chromium.launch({ channel: 'chrome' }), page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 })
await page.setContent(`<body style="margin:0">${svg}`)
await page.screenshot({ path: picture })
await browser.close()
