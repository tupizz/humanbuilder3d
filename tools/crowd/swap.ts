/** From which height the simple net may take over: how far its outline lies from the finer one's. `node tools/crowd/swap.ts <folder>`. */
import { outline } from './sheet.ts'

const TALL = 340, TURNS = [0, 60, 120, 180], { count, clips, picture } = outline(process.argv[2], TALL)
const rim = (mask: Uint8Array, wide: number) => { const out: [number, number][] = []; mask.forEach((v, i) => { if (v && !(mask[i - 1] && mask[i + 1] && mask[i - wide] && mask[i + wide])) out.push([i % wide, (i / wide) | 0]) }); return out }
for (const clip of clips) {
  const all: number[] = [], worst: [number, number][] = []
  for (let i = 0; i < count; i++) {
    const own: number[] = []
    for (const turn of TURNS) {
      const [a, b] = [false, true].map((simple) => { const { mask, width } = picture(i, turn, simple, clip); return rim(mask, width) })
      for (const [one, two] of [[a, b], [b, a]]) for (let k = 0; k < one.length; k += 3) { let near = Infinity; for (const [x, y] of two) near = Math.min(near, (one[k][0] - x) ** 2 + (one[k][1] - y) ** 2); own.push((Math.sqrt(near) / TALL) * 1.7) }
    }
    own.sort((x, y) => x - y)
    worst.push([own[Math.floor(own.length * 0.95)], i])
    all.push(...own)
  }
  all.sort((x, y) => x - y)
  worst.sort((x, y) => y[0] - x[0])
  const at = (q: number) => all[Math.floor(all.length * q)], tall = (m: number) => Math.round(1.7 / m)
  console.log(clip, 'outline apart, mm: half', (at(0.5) * 1000).toFixed(1), '95%', (at(0.95) * 1000).toFixed(1), '99%', (at(0.99) * 1000).toFixed(1), '- 95% within a pixel up to', tall(at(0.95)), 'px, 99% up to', tall(at(0.99)), 'px; worst people', worst.slice(0, 3).map(([m, i]) => `${i} (${(m * 1000).toFixed(0)} mm)`).join(', '))
}
