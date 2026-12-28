/** Draws people from the files of a crowd: `node tools/crowd/sheet.ts <folder> <out.png> [pixels tall] [columns] [enlarge] [degrees,...] [first-last]`. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { carried, matricesAt, normalsOf, readNet, readPerson, type CrowdFile } from '../../src/crowd/format.ts'
import { writePng } from '../preview/png.ts'
import { render, type Picture } from '../preview/raster.ts'
import { sheet } from '../preview/sheet.ts'

const [folder, out, tall = '130', columns = '8', times = '1', turns = '0,90,180', some] = process.argv.slice(2)
const bytes = (name: string) => { const b = readFileSync(join(folder, name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer }
const file: CrowdFile = JSON.parse(readFileSync(join(folder, 'crowd.json'), 'utf8')), net = readNet(file, bytes('net.bin')), people = bytes('people.bin'), moves = bytes('moves.bin')
const linear = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
/** forearm and shin as the T-shirt and the long trousers leave them */
const paint = file.zones.map((z) => file.paints.indexOf(z === 'forearm' ? 'skin' : z === 'shin' ? 'trousers' : z))

/** `pixels` is the height of somebody of 1.70 m. */
export function drawn(index: number, azimuth: number, pixels: number): Picture {
  const p = readPerson(file, people, index), positions = carried(net, file.carry, p.positions, matricesAt(file, moves, file.people[index].moves[0], 0, p.joints))
  const colors = Float32Array.from(positions, (_, i) => { const v = (i / 3) | 0; return linear(p.colors[paint[net.zone[v]] * 3 + (i % 3)]) * p.tone[v] })
  const span = 2.12, height = Math.round((pixels * span) / 1.7), width = Math.round(height * 0.5)
  return render([{ positions, indices: Uint32Array.from(net.indices), normals: normalsOf(net, positions), colors }], { azimuth, elevation: 6, target: [0, 0.94, 0], span }, { width, height })
}
const enlarged = ({ width, height, rgb }: Picture, k: number): Picture => {
  const big = new Uint8Array(width * height * k * k * 3)
  for (let y = 0; y < height * k; y++) for (let x = 0; x < width * k; x++) { const i = (((y / k) | 0) * width + ((x / k) | 0)) * 3; big.set(rgb.subarray(i, i + 3), (y * width * k + x) * 3) }
  return { width: width * k, height: height * k, rgb: big }
}
const [first, last] = some ? some.split('-').map(Number) : [0, file.people.length - 1], cells: Picture[] = [], rows: Picture[][] = []
for (let i = first; i <= last; i++) for (const a of turns.split(',').map(Number)) cells.push(enlarged(drawn(i, a, +tall), +times))
for (let i = 0; i < cells.length; i += +columns) rows.push(cells.slice(i, i + +columns))
const s = sheet(rows)
writePng(out, s.width, s.height, s.rgb)
