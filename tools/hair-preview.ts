/**
 * node tools/hair-preview.ts [--query "s=3&hr.length=long"]... [--views 0,40,90,180] [--views 0,temple:20,crown:180] [--focus head|bust|hairline|crown|temple] [--samples 2] [--light studio|side|back] [--blink 1] [--bald] [--out out/hair/preview.png]
 * People with skin and hair straight from Node, drawn as the page draws them. For the daily work; the page has the last word.
 * Needs out/base/head.bin (docs/face-base.md). The eyes are plain discs here, so these pictures are for judging hair, never for showing a person.
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { buildBody } from '../src/body/build.ts'
import { buildHair } from '../src/hair/build.ts'
import { paintRoots } from '../src/hair/skin.ts'
import { placesOf } from '../src/hair/places.ts'
import { bodyShift, fitted, withBody } from '../src/hair/under.ts'
import { buildBaseHead, prepareBase } from '../src/head/base/face.ts'
import { unpack } from '../src/head/base/file.ts'
import { measure } from '../src/person/measure.ts'
import { skullOf } from '../src/render/light.ts'
import { vertexNormals } from '../src/person/part.ts'
import { fromQuery } from '../src/person/url.ts'
import { paintSkin } from '../src/skin/paint.ts'
import { picture, type Solid, type View } from './hair-render.ts'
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
    blink: { type: 'string', default: '0' },
    bald: { type: 'boolean', default: false },
    out: { type: 'string', default: 'out/hair/preview.png' },
  },
})

const flat = (part: { positions: Float32Array; indices: Uint32Array }, color: [number, number, number]): Solid => ({
  positions: part.positions, indices: part.indices, normals: vertexNormals(part.positions, part.indices),
  colors: new Float32Array(part.positions.length).map((_, i) => color[i % 3]),
})

mkdirSync('out/hair', { recursive: true })
const file = readFileSync('out/base/head.bin')
const base = prepareBase(unpack(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer))
const blink = { eyes_closed_l: Number(values.blink), eyes_closed_r: Number(values.blink) }
const rows: Picture[][] = []
for (const query of values.query) {
  const person = fromQuery(query)
  const { head, parts } = buildBaseHead(base, person, blink)
  const body = buildBody(person), at = placesOf(head), shift = bodyShift(person, at)
  const under = withBody(person, at, body)
  const start = performance.now()
  const hair = values.bald ? undefined : buildHair(person, head, under)
  const ms = performance.now() - start
  const paint = paintSkin(head, person)
  if (values.bald) paint.stubble.fill(0)
  else paintRoots(paint, head, person, undefined)
  const own = fitted(person, at)
  const solids: Solid[] = [{ ...own, normals: vertexNormals(own.positions, own.indices), colors: paint.color, stubble: paint.stubble }]
  // A plain dark top, only here, so that the hair is what one looks at.
  const chest = measure(person).heights.suprasternale - 0.035 + shift[1]
  const torso = flat({ positions: under.positions.slice(head.positions.length), indices: body.indices }, [0.024, 0.03, 0.044])
  for (let i = 0; i < torso.positions.length; i += 3) if (torso.positions[i + 1] > chest) torso.colors.set(paint.color.subarray(0, 3), i)
  solids.push(torso)
  // The iris is drawn by a shader on the page; here a dark disc stands for it.
  const eye = flat(parts.cornea, [0.6, 0.57, 0.53])
  for (let i = 0; i < eye.positions.length; i += 3) {
    const c = head.eyes[eye.positions[i] > 0 ? 0 : 1]
    if (Math.hypot(eye.positions[i] - c[0], eye.positions[i + 1] - c[1]) < 0.0058 && eye.positions[i + 2] > c[2]) eye.colors.set([0.03, 0.016, 0.009], i)
  }
  solids.push(eye)
  const skull = skullOf(head)
  const o = head.origin, l = head.landmarks
  const frames: Record<string, [[number, number, number], number]> = {
    head: [[0, o[1] + 0.005, o[2]], 0.36], bust: [[0, o[1] - 0.12, o[2]], 0.66], hairline: [[0.02, l.tr[1] - 0.004, l.tr[2]], 0.1],
    temple: [[0.07, o[1] + 0.03, o[2] + 0.02], 0.12], crown: [[0, o[1] + 0.11, o[2] - 0.03], 0.2],
    brow: [[Math.abs(l.ex[0]) * 0.75, l.en[1] + 0.008, l.en[2]], 0.075], eye: [[Math.abs(l.ex[0]) * 0.72, l.en[1], l.en[2]], 0.045], brows: [[0, l.en[1] + 0.012, l.en[2]], 0.15], mouth: [[0, l.sto[1] - 0.012, l.sto[2]], 0.13],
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
    return picture(solids, hair, { target, span, azimuth: Number(azimuth), elevation: focus === 'crown' ? 50 : Number(values.elevation), light: values.light as View['light'], skull }, size, Math.round(size * 1.1), Number(values.samples))
  })
  rows.push(row)
  if (hair) console.log('  L* median, share under 6:', row.map(({ lightness: l }) => `${l.sort((a, b) => a - b)[l.length >> 1]?.toFixed(0)} ${((100 * l.filter((v) => v < 6).length) / l.length).toFixed(0)}%`).join(', '))
}
const out = sheet(rows)
writePng(values.out, out.width, out.height, out.rgb)
