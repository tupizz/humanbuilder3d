/**
 * node tools/hair/partings.ts [--query "s=8240&..."]... [--seeds 40] [--from 5001] [--styles bob,locs] [--every] [--workers 4] [--out out/hair/partings.json]
 * Two things that go wrong where hair parts, counted on people nobody chose:
 * a dark patch on the skin of the parting, in the picture of it from in front and above, and a loc or braid that comes out through the shirt.
 * It also counts partings whose front end lies open, for the patch must not be traded for a spot of bare skin.
 * Each seed wears every rope and a third of the other cuts with a parting; with --every all of them, which takes three times as long.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { STYLES, type Style } from '../../src/hair/styles.ts'
import { createPerson, type Person, type PersonPatch } from '../../src/person/person.ts'
import { fromQuery, toQuery } from '../../src/person/url.ts'
import { LOOSE, measurer, OPEN, PARTED, ROPES, WIDE, type Found } from './parted.ts'

/** one person of the count */
type Counted = Found & { seed: number; sex: number; query: string }

const { values } = parseArgs({ options: { query: { type: 'string', multiple: true }, seeds: { type: 'string', default: '40' }, from: { type: 'string', default: '5001' }, styles: { type: 'string' }, every: { type: 'boolean', default: false }, workers: { type: 'string', default: '4' }, out: { type: 'string', default: 'out/hair/partings.json' } } })

/** What one seed is measured with. A cut that one sex never wears is not put on it; kind of hair and age go round. */
function cases(seed: number, n: number): Person[] {
  if (values.query) return [fromQuery(values.query[n])]
  const asked = values.styles?.split(',')
  return PARTED.flatMap((style) => {
    const s: Style = STYLES[style], rope = ROPES.includes(style), at = LOOSE.indexOf(style)
    if (asked ? !asked.includes(style) : !values.every && !rope && (at + n) % 3) return []
    const turn = Math.floor(n / 3), sex = s.men && s.women ? turn % 2 : s.men ? 1 : 0, curls = s.curls.filter((c) => !s.asked?.includes(c))
    return [createPerson(seed, { sex, age: 18 + ((seed * 7) % 55), hair: { style, type: curls[(turn >> 1) % curls.length] } } as PersonPatch)]
  })
}

if (!isMainThread) {
  const measure = await measurer()
  // A seed has one body for each sex, so those of one sex come together.
  for (const [seed, n] of workerData as [number, number][]) for (const person of cases(seed, n).sort((a, b) => a.sex - b.sex)) parentPort!.postMessage({ ...measure(person, values.query ? undefined : `${seed} ${person.sex}`), seed, sex: person.sex, query: toQuery(person) })
} else {
  const start = performance.now(), count = Number(values.workers), all: Counted[] = [], seeds = values.query?.map((query, n): [number, number] => [fromQuery(query).seed, n]) ?? Array.from({ length: Number(values.seeds) }, (_, n): [number, number] => [Number(values.from) + n, n])
  await Promise.all(Array.from({ length: count }, (_, w) => new Promise<void>((done, failed) => {
    const worker = new Worker(new URL(import.meta.url), { argv: process.argv.slice(2), workerData: seeds.filter((_, i) => i % count === w) })
    worker.on('message', (one: Counted) => all.push(one)).on('error', failed).on('exit', () => done())
  })))
  all.sort((a, b) => PARTED.indexOf(a.style) - PARTED.indexOf(b.style) || a.seed - b.seed)
  const bare = (f: Counted) => (f.open ?? 0) > OPEN, bad = (f: Counted) => (f.through ? f.through.length > 0 : f.patch! >= WIDE)
  for (const style of PARTED) {
    const some = all.filter((f) => f.style === style), wrong = some.filter(bad)
    if (some.length) console.log(`${style.padEnd(10)} ${String(wrong.length).padStart(3)} of ${some.length}  ${ROPES.includes(style) ? '' : `(${some.filter(bare).length} open)  `}${wrong.map((f) => (f.through ? `${f.seed} (${f.through.length})` : `${f.seed} ${f.curl} ${f.shade} ${f.patch} mm2 by ${f.deep} at ${f.at}`)).join(', ')}`)
  }
  const loose = all.filter((f) => !f.through), tied = all.filter((f) => f.through)
  console.log(`${loose.filter(bad).length} of ${loose.length} heads with a dark patch on the parting, ${loose.filter(bare).length} with its front end open, ${tied.filter(bad).length} of ${tied.length} with a loc or braid through the shirt; ${seeds.length} seeds from ${seeds[0][0]}, ${((performance.now() - start) / 1000).toFixed(0)} s`)
  mkdirSync(dirname(values.out), { recursive: true })
  writeFileSync(values.out, JSON.stringify(all, null, 1))
  if (all.some(bad)) process.exitCode = 1
}
