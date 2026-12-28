/**
 * npm run preview -- [--subject file.ts] [--seed 1] [--query "s=3&h=1.8"] [--views front,side,back,three]
 *                    [--mode clay|edges|weights] [--pose name] [--focus name] [--size 420x900] [--out out/x.png]
 * --seed and --query may repeat: one row per person.
 */
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { createPerson, type Person } from '../../src/person/person.ts'
import { fromQuery } from '../../src/person/url.ts'
import { writePng } from './png.ts'
import { render, type Picture } from './raster.ts'
import { label, sheet } from './sheet.ts'
import type { Subject } from './subject.ts'

const { values } = parseArgs({
  options: {
    subject: { type: 'string', default: 'tools/preview/subjects/neck.ts' },
    seed: { type: 'string', multiple: true },
    query: { type: 'string', multiple: true },
    views: { type: 'string', default: 'front,side,back,three' },
    mode: { type: 'string', default: 'clay' },
    pose: { type: 'string', multiple: true },
    focus: { type: 'string' },
    size: { type: 'string', default: '420x900' },
    out: { type: 'string', default: 'out/preview.png' },
  },
})

const AZIMUTH: Record<string, number> = { front: 0, side: 90, back: 180, three: 35, backthree: 145, right: -90, threeright: -35 }

const started = performance.now()
const subject = (await import(pathToFileURL(resolve(values.subject)).href)).default as Subject
const people: Person[] = [...(values.seed ?? []).map((s) => createPerson(Number(s))), ...(values.query ?? []).map((q) => fromQuery(q))]
if (!people.length) people.push(createPerson(1))
const [width, height] = values.size.split('x').map(Number)
const poses = values.pose ?? ['rest']
const rows: Picture[][] = []
for (const person of people) {
  for (const pose of poses) {
    const { meshes, frame } = subject(person, { pose, mode: values.mode, focus: values.focus })
    rows.push(
      values.views.split(',').map((name, i) => {
        const [azimuth, elevation] = name in AZIMUTH ? [AZIMUTH[name], 4] : name.split(':').map(Number)
        const picture = render(meshes, { azimuth, elevation: elevation ?? 4, ...frame }, { width, height, edges: values.mode === 'edges', floor: !values.focus })
        if (i === 0) label(picture, `${person.sex >= 0.5 ? 'M' : 'F'} ${person.age} ${person.height.toFixed(2)} F${Math.round(person.fat * 100)} M${person.muscle} ${pose === 'rest' ? '' : pose}`, 8, 8, Math.max(2, Math.round(width / 160)))
        return picture
      }),
    )
  }
}
const result = sheet(rows)
writePng(values.out, result.width, result.height, result.rgb)
console.log(`${resolve(values.out)} ${result.width}x${result.height} in ${((performance.now() - started) / 1000).toFixed(1)}s`)
