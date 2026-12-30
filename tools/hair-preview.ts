/**
 * node tools/hair-preview.ts [--query "s=3&hr.length=long"]... [--views 0,40,90,180] [--views 0,temple:20,crown:180] [--focus head|bust|person|hairline|crown|temple] [--samples 2] [--light studio|side|back] [--bald] [--out out/hair/preview.png]
 * People with skin and hair straight from Node, drawn as the page draws them. For the daily work; the page has the last word.
 * The eyes are plain discs here, so these pictures are for judging hair, never for showing a person.
 */
import { mkdirSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { buildHair } from '../src/hair/build.ts'
import { fromQuery } from '../src/person/url.ts'
import { skullOf } from '../src/render/light.ts'
import { picture, type View } from './hair-render.ts'
import { dressed } from './people.ts'
import { writePng } from './preview/png.ts'
import type { Picture } from './preview/raster.ts'
import { sheet } from './preview/sheet.ts'

const { values } = parseArgs({
  options: {
    query: { type: 'string', multiple: true, default: ['s=3'] },
    views: { type: 'string', default: '0,40,90,180' },
    focus: { type: 'string', default: 'head' },
    light: { type: 'string', default: 'studio' },
    elevation: { type: 'string', default: '0' },
    size: { type: 'string', default: '420' },
    samples: { type: 'string', default: '2' },
    bald: { type: 'boolean', default: false },
    out: { type: 'string', default: 'out/hair/preview.png' },
  },
})

mkdirSync('out/hair', { recursive: true })
const rows: Picture[][] = []
for (const query of values.query) {
  const person = fromQuery(query)
  const { head, under, solids } = dressed(person)
  const start = performance.now()
  const hair = values.bald ? undefined : buildHair(person, head, under)
  const ms = performance.now() - start
  if (values.bald) solids[0].stubble?.fill(0)
  const skull = skullOf(head)
  const o = head.origin, l = head.landmarks
  const frames: Record<string, [[number, number, number], number]> = {
    head: [[0, o[1] + 0.005, o[2]], 0.36], bust: [[0, o[1] - 0.12, o[2]], 0.66], person: [[0, o[1] - 0.75, o[2]], 2.3], hairline: [[0.02, l.tr[1] - 0.004, l.tr[2]], 0.1],
    tie: [[0, o[1] + 0.04, o[2] - 0.12], 0.09], ear: [[0.07, o[1] + 0.03, o[2] - 0.012], 0.07], temple: [[0.07, o[1] + 0.03, o[2] + 0.02], 0.12], crown: [[0, o[1] + 0.11, o[2] - 0.03], 0.2],
    brow: [[Math.abs(l.ex[0]) * 0.75, l.en[1] + 0.008, l.en[2]], 0.075], eye: [[Math.abs(l.ex[0]) * 0.72, l.en[1], l.en[2]], 0.045], brows: [[0, l.en[1] + 0.012, l.en[2]], 0.15], mouth: [[0, l.sto[1] - 0.012, l.sto[2]], 0.13], beard: [[0, l.sto[1] - 0.01, o[2] + 0.03], 0.19], chin: [[0, l.sto[1] - 0.03, o[2] + 0.04], 0.19],
  }
  if (hair) {
    const count = Object.entries(hair.parts).map(([k, r]) => `${k} ${hair.strands[k as 'head'].length}/${r.indices.length / 3}`)
    console.log(query, `${hair.spec.curl} ${hair.spec.cut}`, `${ms.toFixed(0)} ms`, 'strands/triangles:', count.join(', '))
  }
  const size = Number(values.size)
  // One build, every view: "--views 0,90,temple:20" mixes whole heads with details.
  const row = values.views.split(',').map((view) => {
    const [focus, azimuth] = view.includes(':') ? view.split(':') : [values.focus, view]
    const [target, span] = frames[focus]
    return picture(solids, hair, { target, span, azimuth: Number(azimuth), elevation: focus === 'crown' ? 50 : focus === 'chin' ? -35 : Number(values.elevation), light: values.light as View['light'], skull }, size, Math.round(size * 1.1), Number(values.samples))
  })
  rows.push(row)
  if (hair) console.log('  L* median, share under 6:', row.map(({ lightness: l }) => `${l.sort((a, b) => a - b)[l.length >> 1]?.toFixed(0)} ${((100 * l.filter((v) => v < 6).length) / l.length).toFixed(0)}%`).join(', '))
}
const out = sheet(rows)
writePng(values.out, out.width, out.height, out.rgb)
