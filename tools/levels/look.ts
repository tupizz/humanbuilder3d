/** Clay pictures of the three versions side by side: `node tools/levels/look.ts <out.png> <pixels a person is tall> <azimuth,...> <seed,...> [head|bent|rest]`. They stand with their clothes fitted to the pose; `bent` and `rest` show the clothes as they were cut. */
import { readFileSync } from 'node:fs'
import { createPerson } from '../../src/person/person.ts'
import { vertexNormals } from '../../src/person/part.ts'
import { readLevels } from '../../src/levels/file.ts'
import { reduced, SHEETS, thinned, type Onto } from '../../src/levels/thin.ts'
import { writePng } from '../preview/png.ts'
import { render } from '../preview/raster.ts'
import { sheets } from './people.ts'

const [out, tall, turns, seeds, how = ''] = process.argv.slice(2), levels: (Onto | undefined)[] = [undefined, ...(await readLevels(readFileSync(new URL('../../src/levels/data/levels-1.bin', import.meta.url)))).levels]
const TONE = { body: [0.45, 0.3, 0.22], head: [0.45, 0.3, 0.22], shirt: [0.5, 0.55, 0.6], trousers: [0.16, 0.2, 0.3] }, rows: Uint8Array[][] = [], head = how === 'head'
let wide = 0, high = 0
for (const seed of seeds.split(',').map(Number)) {
  const one = sheets(createPerson(seed)), at = how === 'bent' ? one.bent() : how === 'rest' ? undefined : one.standing(), H = one.person.height, span = head ? 0.36 : H * 1.08, height = Math.round((+tall * span) / H), width = Math.round(height * (head ? 0.9 : how === 'bent' ? 0.8 : 0.45)), row: Uint8Array[] = []
  for (const azimuth of turns.split(',').map(Number)) for (const onto of levels) {
    const positions: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = []
    for (const name of SHEETS) {
      const s = one.all[name], p = at?.[name] ?? s.positions, first = positions.length / 3, n = vertexNormals(p, s.indices)
      for (const v of p) positions.push(v)
      for (const v of n) normals.push(v)
      for (let v = 0; v < p.length / 3; v++) colors.push(...TONE[name])
      for (const v of !onto ? s.indices : name === 'shirt' || name === 'trousers' ? reduced(one.clothes[name], s.indices, [levels[1]![name], levels[2]![name]])[levels.indexOf(onto) - 1] : thinned(s.indices, onto[name])) indices.push(v + first)
    }
    if (azimuth === +turns.split(',')[0]) console.log(seed, indices.length / 3)
    row.push(render([{ positions: Float32Array.from(positions), normals: Float32Array.from(normals), colors: Float32Array.from(colors), indices: Uint32Array.from(indices) }], { azimuth, elevation: 4, target: [0, head ? H - 0.13 : H / 2, 0], span }, { width, height, supersample: 2 }).rgb)
  }
  rows.push(row); wide = Math.max(wide, width * row.length); high += height
  ;(row as unknown as { size: number[] }).size = [width, height]
}
const rgb = new Uint8Array(wide * high * 3).fill(255)
let top = 0
for (const row of rows) { const [w, h] = (row as unknown as { size: number[] }).size; row.forEach((p, i) => { for (let y = 0; y < h; y++) rgb.set(p.subarray(y * w * 3, (y + 1) * w * 3), ((top + y) * wide + i * w) * 3) }); top += h }
writePng(out, wide, high, rgb)
