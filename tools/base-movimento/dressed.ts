/** Somebody dressed, from the front and half aside, who stands, crouches and gets up again: node tools/base-movimento/dressed.ts <who> <film.mp4> [frames a second]
 *  Drawn in clay by Node, with the same clothes the page fits. SPORT=1 for shorts. */
import { spawn } from 'node:child_process'
import { PEOPLE } from '../clothes/clay.ts'
import { moves } from '../../src/motion/analyse.ts'
import { createRig } from '../../src/motion/solver.ts'
import { vertexNormals } from '../../src/person/part.ts'
import { render } from '../preview/raster.ts'
import { clay } from '../preview/subjects/learned.ts'
import { lap, worn } from './lap.ts'

const [who, file, rate = '24'] = process.argv.slice(2), fps = Number(rate), W = 600, H = 900, body = lap(PEOPLE[who] ?? who), m = moves(createRig(body.f.measures), body.f.person)
// a version from before the clothes could speak is filmed with the same tool
if ('wear' in m) m.wear({ lap: worn(body) })
const film = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W * 2}x${H}`, '-r', rate, '-i', '-', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', file], { stdio: ['pipe', 'inherit', 'inherit'] }), done = new Promise((end) => film.on('close', end))
const SECONDS = 8.5
for (let i = 0, drawn = 0; i < SECONDS * 60; i++) {
  if (i === 60) void m.command({ action: 'crouch', depth: 1 })
  if (i === 300) void m.command({ action: 'stop' })
  const { world } = m.advance(1 / 60)
  if ((i / 60) * fps < drawn) continue
  drawn++
  const q = body.at(world), { dressed: d } = q, hide = new Set<string>(), all = clay(q.bare)
  d.hidden.forEach((h, t) => h && hide.add(body.f.joined.indices.subarray(t * 3, t * 3 + 3).join()))
  for (const g of all) { const keep: number[] = []; for (let t = 0; t < g.indices.length; t += 3) if (!hide.has(g.indices.subarray(t, t + 3).join())) keep.push(...g.indices.subarray(t, t + 3)); g.indices = Uint32Array.from(keep); g.colors = Float32Array.from(g.positions, (_, k) => [0.52, 0.47, 0.43][k % 3]) }
  for (const [positions, g, grey] of [[q.shirt, d.shirt, 0.5], [q.trousers, d.trousers, 0]] as const) all.push({ positions, normals: vertexNormals(positions, g.indices), indices: g.indices, colors: Float32Array.from(positions, (_, k) => grey || [0.2, 0.23, 0.3][k % 3]), edges: new Uint32Array() })
  const views = [0, 45].map((azimuth) => render(all, { azimuth, elevation: 6, span: 1.95, target: [0, 0.9, 0.05] }, { width: W, height: H })), frame = Buffer.alloc(W * 2 * H * 3)
  for (let y = 0; y < H; y++) views.forEach((v, k) => Buffer.from(v.rgb.buffer, v.rgb.byteOffset + y * W * 3, W * 3).copy(frame, (y * W * 2 + k * W) * 3))
  if (!film.stdin.write(frame)) await new Promise((go) => film.stdin.once('drain', go))
}
film.stdin.end()
await done
