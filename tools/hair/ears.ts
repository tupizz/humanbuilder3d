/**
 * node tools/hair/ears.ts [--query "s=13&a=31"]... [--seeds 40] [--from 5001] [--workers 4] [--out out/hair/ears.json]
 * How far bare skin reaches up into the hair above the ear, counted on people nobody chose, in the picture of them from both sides.
 * Each seed is measured as a man and as a woman, each with one of the short or medium cuts of that sex; those go round.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'
import { isMainThread, parentPort, workerData } from 'node:worker_threads'
import { placesOf } from '../../src/hair/places.ts'
import { STYLES, STYLE_NAMES, type Style } from '../../src/hair/styles.ts'
import { createPerson, type Person, type PersonPatch } from '../../src/person/person.ts'
import { vertexNormals } from '../../src/person/part.ts'
import { fromQuery, toQuery } from '../../src/person/url.ts'
import { LENS, skullOf } from '../../src/render/light.ts'
import type { SkinPaint } from '../../src/skin/paint.ts'
import { picture } from '../hair-render.ts'
import { dresser, lightness } from './parted.ts'
import { shared } from './pool.ts'

/** mm that the skin reaches up past the hairline over the ear before it looks like a gap in the hair */
export const HIGH = 10

export interface Ear { seed: number; sex: number; style: string; curl: string; shade: string; query: string; /** mm past the hairline, at the worst place of both sides */ rise?: number; /** mm2 of skin that show past it, on the worse side */ area: number }

const PIXELS = 160, SPAN = 0.12
/** mm on the skull: how far up and back the skin is looked at, and over the ear at least so much of a column has to be seen */
const TOP = 70, BACK = -40

export async function ears(): Promise<(person: Person, body?: string) => Ear> {
  const dress = await dresser()
  return (person, of) => {
    const { head, hair, scalp, bare, paint } = dress(person, of), at = placesOf(head), P = head.positions, I = head.indices, N = vertexNormals(P, I), far = SPAN / (2 * Math.tan((LENS.face * Math.PI) / 360)), { style, curl, shade } = hair.spec
    const local = Array.from({ length: P.length / 3 }, (_, v) => scalp.local([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]])), low = Math.ceil(scalp.local([at.origin[0], at.ear.top, at.origin[2]])[1]), front = Math.floor(scalp.local([at.origin[0], at.origin[1], at.ear.front])[2]) - 6
    let rise: number | undefined, area = 0
    for (const side of [1, -1]) {
      const wide = front - BACK + 1, out = new Float32Array(wide * TOP)
      for (let t = 0; t < I.length; t += 3) {
        const [a, b, c] = [local[I[t]], local[I[t + 1]], local[I[t + 2]]], area = (b[2] - a[2]) * (c[1] - a[1]) - (c[2] - a[2]) * (b[1] - a[1])
        if (at.isEar(I[t]) || Math.min(a[0] * side, b[0] * side, c[0] * side) < 25 || Math.abs(area) < 1e-9) continue
        for (let y = Math.max(low, Math.ceil(Math.min(a[1], b[1], c[1]))); y <= Math.min(TOP - 1, Math.max(a[1], b[1], c[1])); y++) for (let z = Math.max(BACK, Math.ceil(Math.min(a[2], b[2], c[2]))); z <= Math.min(front, Math.max(a[2], b[2], c[2])); z++) {
          const u = ((z - a[2]) * (c[1] - a[1]) - (c[2] - a[2]) * (y - a[1])) / area, v = ((b[2] - a[2]) * (y - a[1]) - (z - a[2]) * (b[1] - a[1])) / area
          if (u > -1e-6 && v > -1e-6 && u + v < 1 + 1e-6) out[y * wide + z - BACK] = Math.max(out[y * wide + z - BACK], side * (a[0] + u * (b[0] - a[0]) + v * (c[0] - a[0])))
        }
      }
      const target = scalp.world([side * 65, 45, -15]), look = (drawn: typeof hair | undefined, skin: Pick<SkinPaint, 'color' | 'stubble' | 'cavity'>) => lightness(picture([{ positions: P, normals: N, indices: I, colors: skin.color, stubble: skin.stubble, cavity: skin.cavity }], drawn, { target, span: SPAN, azimuth: side * 90, elevation: 0, light: 'studio', skull: skullOf(head) }, PIXELS, PIXELS, 1).rgb, PIXELS)
      const seen = look(hair, paint), skin = look(undefined, bare)
      const both = (y: number, z: number) => { const d = scalp.world([side * out[y * wide + z - BACK], y, z]).map((v, k) => v - target[k]), size = (PIXELS / SPAN) * (far / (far - side * d[0])), x = PIXELS / 2 - side * d[2] * size, h = PIXELS / 2 - d[1] * size; return [seen(x, h, 2), skin(x, h, 2)] }
      // What the hair itself looks like is told by the side of the head above.
      const hairs: number[] = []
      for (let y = 60; y < TOP; y += 2) for (let z = BACK; z <= front; z += 2) if (out[y * wide + z - BACK]) hairs.push(both(y, z)[0])
      const tone = hairs.sort((a, b) => a - b)[hairs.length >> 1]
      let shown = 0
      for (let z = BACK; z <= front; z++) {
        // Up from the line itself: how far on is the picture nearer to the bare skin than to the hair?
        let line = low
        while (line < TOP && (!out[line * wide + z - BACK] || scalp.inside([side * out[line * wide + z - BACK], line, z]) < 2)) line++
        let up = 0, run = true
        for (let y = line; y < TOP && out[y * wide + z - BACK]; y++) {
          const [now, all] = both(y, z), open = Math.abs(all - tone) >= 8 && (now - tone) / (all - tone) >= 0.5
          run &&= open
          if (run) up++
          if (open) shown++
        }
        if (line < TOP) rise = Math.max(rise ?? 0, up)
      }
      area = Math.max(area, shown)
    }
    return { seed: person.seed, sex: person.sex, style: style!, curl, shade, query: toQuery(person), rise, area }
  }
}

if (process.argv[1] === import.meta.filename) {
  const { values } = parseArgs({ options: { query: { type: 'string', multiple: true }, seeds: { type: 'string', default: '40' }, from: { type: 'string', default: '5001' }, workers: { type: 'string', default: '4' }, out: { type: 'string', default: 'out/hair/ears.json' } } })
  if (!isMainThread) {
    const measure = await ears()
    for (const query of workerData as string[]) parentPort!.postMessage(measure(fromQuery(query)))
  } else {
    const cuts = [1, 0].map((sex) => STYLE_NAMES.filter((name) => { const s: Style = STYLES[name]; return ['short', 'medium'].includes(s.cut) && s[sex ? 'men' : 'women'] > 0 }))
    const people = values.query ?? Array.from({ length: Number(values.seeds) }, (_, n) => [1, 0].map((sex, k) => { const seed = Number(values.from) + n, style = cuts[k][n % cuts[k].length], s: Style = STYLES[style]; return toQuery(createPerson(seed, { sex, age: 18 + ((seed * 7) % 55), hair: { style, type: s.curls[Math.floor(n / cuts[k].length) % s.curls.length] } } as PersonPatch)) })).flat()
    const start = performance.now(), all = (await shared<Ear>(import.meta.url, people, Number(values.workers))).sort((a, b) => b.rise! - a.rise!), high = all.filter((e) => e.rise! >= HIGH)
    for (const e of all.slice(0, Math.max(high.length, values.query ? all.length : 0))) console.log(`${String(e.rise).padStart(3)} mm ${String(e.area).padStart(4)} mm2  ${e.sex ? 'man  ' : 'woman'} ${e.seed} ${e.style} ${e.curl} ${e.shade}`)
    for (const sex of [1, 0]) { const some = all.filter((e) => (e.sex > 0.5 ? 1 : 0) === sex); console.log(`${high.filter((e) => some.includes(e)).length} of ${some.length} ${sex ? 'men' : 'women'} with ${HIGH} mm or more of bare skin past the hairline above an ear, ${(some.reduce((sum, e) => sum + e.rise!, 0) / Math.max(1, some.length)).toFixed(1)} mm and ${(some.reduce((sum, e) => sum + e.area, 0) / Math.max(1, some.length)).toFixed(0)} mm2 in the mean`) }
    console.log(`${people.length} people, ${((performance.now() - start) / 1000).toFixed(0)} s`)
    mkdirSync(dirname(values.out), { recursive: true })
    writeFileSync(values.out, JSON.stringify(all, null, 1))
  }
}
