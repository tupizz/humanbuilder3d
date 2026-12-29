/** Draws people from the files of a crowd: `node tools/crowd/sheet.ts <folder> <out.png> [pixels tall] [columns] [enlarge] [degrees,...] [first-last or a,b] [far|simple|both] [clip] [frame]`. Without a clip it is the first one of each person. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { carried, matricesAt, readNets, readPerson, type CrowdFile } from '../../src/crowd/format.ts'
import { writePng } from '../preview/png.ts'
import { render, type Picture } from '../preview/raster.ts'
import { sheet } from '../preview/sheet.ts'

const linear = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4

/** Opens a folder of build.ts. */
function crowd(folder: string) {
  const bytes = (name: string) => { const b = readFileSync(join(folder, name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer }
  const file: CrowdFile = JSON.parse(readFileSync(join(folder, 'crowd.json'), 'utf8')), nets = readNets(file, bytes('net.bin')), people = bytes('people.bin'), moves = bytes('moves.bin')
  /** forearm and shin as the T-shirt and the long trousers leave them */
  const paint = file.zones.map((z) => file.paints.indexOf(z === 'forearm' ? 'skin' : z === 'shin' ? 'trousers' : z))
  const mesh = (index: number, simple: boolean, clip = 0, frame = 0) => {
    const net = nets[+simple], p = readPerson(file, people, index), own = p.points[+simple], bones = matricesAt(file, moves, file.people[index].moves[clip], frame, p.joints)
    const positions = carried(net, file.carry, own.positions, bones), normals = carried(net, file.carry, own.normals, bones, true)
    for (let i = 0; i < normals.length; i += 3) { const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1; for (let k = 0; k < 3; k++) normals[i + k] /= l }
    const colors = Float32Array.from(positions, (_, i) => { const v = (i / 3) | 0; return linear(p.colors[paint[net.zone[v]] * 3 + (i % 3)]) * own.tone[v] })
    return { positions, indices: Uint32Array.from(net.indices), normals, colors }
  }
  return { file, mesh }
}
const SPAN = 2.12, looking = (azimuth: number) => ({ azimuth, elevation: 6, target: [0, 0.94, 0] as [number, number, number], span: SPAN })

/** The outlines of a crowd as masks, a person of 1.70 m `tall` pixels high. */
export function outline(folder: string, tall: number) {
  const { file, mesh } = crowd(folder), height = Math.round((tall * SPAN) / 1.7), width = Math.round(height * 0.7), names = file.people[0].moves.map((m) => m.name)
  return {
    count: file.people.length, clips: names,
    picture: (index: number, azimuth: number, simple: boolean, clip: string) => {
      const at = names.indexOf(clip), { positions: p, indices } = mesh(index, simple, at, file.people[index].moves[at].frames >> 2), mask = new Uint8Array(width * height), a = (azimuth * Math.PI) / 180, k = height / SPAN
      const x = (v: number) => width / 2 + (p[v * 3] * Math.cos(a) - p[v * 3 + 2] * Math.sin(a)) * k, y = (v: number) => height - 0.12 * k - p[v * 3 + 1] * k
      for (let t = 0; t < indices.length; t += 3) {
        const [X, Y] = [x, y].map((f) => [0, 1, 2].map((c) => f(indices[t + c]))), area = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0])
        if (!area) continue
        for (let j = Math.max(0, Math.floor(Math.min(...Y))); j <= Math.min(height - 1, Math.max(...Y)); j++) for (let i = Math.max(0, Math.floor(Math.min(...X))); i <= Math.min(width - 1, Math.max(...X)); i++) {
          const u = ((X[1] - i) * (Y[2] - j) - (X[2] - i) * (Y[1] - j)) / area, v = ((X[2] - i) * (Y[0] - j) - (X[0] - i) * (Y[2] - j)) / area
          if (u >= 0 && v >= 0 && u + v <= 1) mask[j * width + i] = 1
        }
      }
      return { mask, width }
    },
  }
}

const enlarged = ({ width, height, rgb }: Picture, k: number): Picture => {
  const big = new Uint8Array(width * height * k * k * 3)
  for (let y = 0; y < height * k; y++) for (let x = 0; x < width * k; x++) { const i = (((y / k) | 0) * width + ((x / k) | 0)) * 3; big.set(rgb.subarray(i, i + 3), (y * width * k + x) * 3) }
  return { width: width * k, height: height * k, rgb: big }
}
if (import.meta.main) {
  /** where the clip of that name stands */
  const clipOf = (i: number, name: string) => { const all = file.people[i].moves.map((m) => m.name), at = name ? all.indexOf(name) : 0; if (at < 0) throw new Error(`there is no clip "${name}": ${all.join(', ')}`); return at }
  const [folder, out, tall = '130', columns = '8', times = '1', turns = '0,90,180', some = '', kind = 'far', move = '', frame = '0'] = process.argv.slice(2)
  const { file, mesh } = crowd(folder), height = Math.round((+tall * SPAN) / 1.7), size = { width: Math.round(height * 0.5), height }
  const list = some.includes('-') ? ((a) => Array.from({ length: a[1] - a[0] + 1 }, (_, i) => a[0] + i))(some.split('-').map(Number)) : some ? some.split(',').map(Number) : file.people.map((_, i) => i)
  const cells = list.flatMap((i) => turns.split(',').flatMap((a) => (kind === 'both' ? [false, true] : [kind === 'simple']).map((simple) => enlarged(render([mesh(i, simple, clipOf(i, move), +frame)], looking(+a), size), +times))))
  const s = sheet(Array.from({ length: Math.ceil(cells.length / +columns) }, (_, r) => cells.slice(r * +columns, (r + 1) * +columns)))
  writePng(out, s.width, s.height, s.rgb)
}
