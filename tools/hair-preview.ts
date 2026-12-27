/**
 * node tools/hair-preview.ts [--query "s=3&hr.length=long"]... [--views 0,35,90,180] [--focus head|bust] [--out out/hair/preview.png]
 * Clay body and head with every strand drawn as a flat ribbon, to judge the form without a browser.
 */
import { mkdirSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { buildBody } from '../src/body/build.ts'
import { buildHair } from '../src/hair/build.ts'
import type { Strand } from '../src/hair/strand.ts'
import { buildHeadScene } from '../src/head/scene.ts'
import { clayMeshes } from '../src/head/subject.ts'
import { joinPerson } from '../src/person/join.ts'
import { fromQuery } from '../src/person/url.ts'
import { writePng } from './preview/png.ts'
import { render, type Picture, type PreviewMesh } from './preview/raster.ts'
import { sheet } from './preview/sheet.ts'

const { values } = parseArgs({
  options: {
    query: { type: 'string', multiple: true, default: ['s=3'] },
    views: { type: 'string', default: '0,35,90,180' },
    focus: { type: 'string', default: 'head' },
    out: { type: 'string', default: 'out/hair/preview.png' },
  },
})

/** Flat ribbons facing a camera at this azimuth. */
function ribbons(strands: Strand[], azimuth: number, color: number[], light: (s: Strand) => number): PreviewMesh {
  const a = (azimuth * Math.PI) / 180
  const view = [Math.sin(a), 0, Math.cos(a)]
  const positions: number[] = [], colors: number[] = [], indices: number[] = [], normals: number[] = []
  for (const s of strands) {
    const p = s.points, n = p.length / 3
    const shade = light(s)
    for (let i = 0; i < n; i++) {
      const b = Math.max(0, i - 1) * 3, c = Math.min(n - 1, i + 1) * 3
      const t = [p[c] - p[b], p[c + 1] - p[b + 1], p[c + 2] - p[b + 2]]
      let side = [t[1] * view[2] - t[2] * view[1], t[2] * view[0] - t[0] * view[2], t[0] * view[1] - t[1] * view[0]]
      const l = Math.hypot(...side) || 1
      const half = Math.max(0.00012, s.width * (s.column === 4 ? 0.8 : 0.3))
      side = side.map((v) => (v / l) * half)
      for (const sign of [-1, 1]) {
        positions.push(p[i * 3] + side[0] * sign, p[i * 3 + 1] + side[1] * sign, p[i * 3 + 2] + side[2] * sign)
        normals.push(view[0] * 0.5, 0.6, view[2] * 0.5)
        colors.push(color[0] * shade, color[1] * shade, color[2] * shade)
      }
      if (i > 0) {
        const v = positions.length / 3 - 4
        indices.push(v, v + 1, v + 3, v, v + 3, v + 2)
      }
    }
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices), colors: new Float32Array(colors), normals: new Float32Array(normals), edges: new Uint32Array() }
}

mkdirSync('out/hair', { recursive: true })
const rows: Picture[][] = []
for (const query of values.query) {
  const person = fromQuery(query)
  const scene = buildHeadScene(person)
  const body = joinPerson(buildBody(person), scene.head)
  const hair = buildHair(person, scene.head, body)
  const o = scene.head.origin
  const frame = values.focus === 'bust' ? { target: [0, o[1] - 0.12, o[2]] as [number, number, number], span: 0.66 } : { target: [0, o[1] + 0.005, o[2]] as [number, number, number], span: 0.36 }
  const skin: PreviewMesh = { positions: body.positions, indices: body.indices }
  rows.push(values.views.split(',').map(Number).map((azimuth) => {
    const strands = Object.values(hair.strands).map((list) => ribbons(list, azimuth, [0.11, 0.07, 0.045], (s) => (s.white ? 6 : 0.5 + s.random)))
    return render([skin, ...clayMeshes(scene, true).slice(1), ...strands], { azimuth, elevation: 0, ...frame }, { width: 420, height: 460, floor: false })
  }))
}
const out = sheet(rows)
writePng(values.out, out.width, out.height, out.rgb)
console.log(values.out)
