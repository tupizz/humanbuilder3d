/**
 * The films of film.ts without a browser: the same people, clips and camera, drawn on the processor with a plain light and a shadow on the floor.
 *   node tools/crowd/clay.ts street <folder> <out.mp4> [seconds] [people] [first person]
 *   node tools/crowd/clay.ts acts <folder> <out.mp4> [seconds] [people] [first person]
 * A name that ends in .png keeps the single moment `seconds`. Four processes share a film.
 */
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { carried, readNets, readPerson, type CrowdFile } from '../../src/crowd/format.ts'
import { writePng } from '../preview/png.ts'
import { acts, street } from './stage/plan.ts'

const FPS = 30, WORKERS = 4, SWAP = 54, args: string[] = isMainThread ? process.argv.slice(2) : workerData.args
const [kind, folder, out, amount = '16', people = kind === 'acts' ? '4' : '200', from = '0'] = args
const size = kind === 'acts' ? { width: 1080, height: 1350 } : { width: 780, height: 1688 }

/** Draws the scene at one moment. */
function painter() {
  const { width, height } = size, W = width * 2, H = height * 2, bytes = (name: string) => { const b = readFileSync(join(folder, name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer }
  const file: CrowdFile = JSON.parse(readFileSync(join(folder, 'crowd.json'), 'utf8')), nets = readNets(file, bytes('net.bin')), rows = bytes('people.bin'), read = file.people.map((_, i) => readPerson(file, rows, i)), moves = new Int16Array(bytes('moves.bin')), joints = read.map((p) => p.joints)
  const { eye, actors } = kind === 'acts' ? acts(file, moves, joints, +people, +from) : street(file, moves, joints, +people, width / height)
  const linear = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4, paint = file.zones.map((z) => file.paints.indexOf(z === 'forearm' ? 'skin' : z === 'shin' ? 'trousers' : z))
  const ahead = eye.to.map((v, k) => v - eye.at[k]), long = Math.hypot(...ahead), f = ahead.map((v) => v / long), side = Math.hypot(f[0], f[2]), r = [-f[2] / side, 0, f[0] / side], u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], zoom = H / 2 / Math.tan((eye.fov * Math.PI) / 360)
  const sun = [-0.42, 0.78, 0.46], bones = new Float32Array(file.bones.length * 12), depth = new Float32Array(W * H), shade = new Uint8Array(W * H), picture = new Float32Array(W * H * 3), simple = actors.map(() => false)
  const sky = [0.5, 0.6, 0.68], floor = [0.33, 0.32, 0.3], X = new Float32Array(4096), Y = new Float32Array(4096), Z = new Float32Array(4096)
  const seen = (x: number, y: number, z: number, i: number) => { const a = x - eye.at[0], b = y - eye.at[1], c = z - eye.at[2], d = a * f[0] + b * f[1] + c * f[2]; X[i] = W / 2 + ((a * r[0] + b * r[1] + c * r[2]) * zoom) / d; Y[i] = H / 2 - ((a * u[0] + b * u[1] + c * u[2]) * zoom) / d; Z[i] = 1 / d }
  const fill = (a: number, b: number, c: number, put: (at: number, p: number, q: number, z: number) => void) => {
    const area = (X[b] - X[a]) * (Y[c] - Y[a]) - (X[c] - X[a]) * (Y[b] - Y[a])
    if (!area || Z[a] <= 0 || Z[b] <= 0 || Z[c] <= 0) return
    const y1 = Math.min(H - 1, Math.floor(Math.max(Y[a], Y[b], Y[c]))), x0 = Math.max(0, Math.floor(Math.min(X[a], X[b], X[c]))), x1 = Math.min(W - 1, Math.floor(Math.max(X[a], X[b], X[c])))
    for (let y = Math.max(0, Math.floor(Math.min(Y[a], Y[b], Y[c]))); y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const p = ((X[c] - x - 0.5) * (Y[a] - y - 0.5) - (X[a] - x - 0.5) * (Y[c] - y - 0.5)) / area, q = ((X[a] - x - 0.5) * (Y[b] - y - 0.5) - (X[b] - x - 0.5) * (Y[a] - y - 0.5)) / area
      if (p >= 0 && q >= 0 && p + q <= 1) put(y * W + x, p, q, Z[a] * (1 - p - q) + Z[b] * p + Z[c] * q)
    }
  }
  const mesh = (positions: Float32Array, indices: ArrayLike<number>, normals: Float32Array, colors: (v: number, k: number) => number) => {
    const n = positions.length / 3, lit = new Float32Array(n * 3)
    // first what it hides from the sun, on the floor
    for (let v = 0; v < n; v++) { const high = Math.max(0, positions[v * 3 + 1]) / sun[1]; seen(positions[v * 3] - sun[0] * high, 0.002, positions[v * 3 + 2] - sun[2] * high, v) }
    for (let t = 0; t < indices.length; t += 3) fill(indices[t], indices[t + 1], indices[t + 2], (at) => { shade[at] = 1 })
    for (let v = 0; v < n; v++) {
      seen(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2], v)
      const [x, y, z] = normals.subarray(v * 3, v * 3 + 3), l = Math.hypot(x, y, z) || 1, key = Math.max(0, (x * sun[0] + y * sun[1] + z * sun[2]) / l), light = 1.5 * key + 0.42 + 0.22 * (y / l)
      for (let k = 0; k < 3; k++) lit[v * 3 + k] = colors(v, k) * light
    }
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]]
      fill(a, b, c, (at, p, q, z) => { if (z > depth[at]) { depth[at] = z; for (let k = 0; k < 3; k++) picture[at * 3 + k] = lit[a * 3 + k] * (1 - p - q) + lit[b * 3 + k] * p + lit[c * 3 + k] * q } })
    }
  }
  const CUBE = [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]].map(([axis, way]) => { const n = [0, 0, 0]; n[axis] = way; return { n, corners: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const c = [0, 0, 0]; c[axis] = way; c[(axis + 1) % 3] = a; c[(axis + 2) % 3] = b; return c }) } })
  return (seconds: number): Uint8Array => {
    depth.fill(0); shade.fill(0)
    actors.forEach(({ player, person, shift }, i) => {
      const { clip, share } = player.write(seconds + shift, bones, 0), far = Math.hypot(bones[3] - eye.at[0], 0.9 - eye.at[1], bones[11] - eye.at[2])
      simple[i] = (1.7 * height) / (2 * Math.tan((eye.fov * Math.PI) / 360) * far) < SWAP * (simple[i] ? 1.06 : 1)
      const net = nets[+simple[i]], p = read[person], own = p.points[+simple[i]]
      mesh(carried(net, file.carry, own.positions, bones), net.indices, carried(net, file.carry, own.normals, bones, true), (v, k) => linear(p.colors[paint[net.zone[v]] * 3 + k]) * own.tone[v])
      if (kind !== 'acts' || !clip.box) return
      const { size: s, places } = clip.box, x = share * clip.frames, a = Math.min(clip.frames - 1, Math.floor(x)), b = Math.min(clip.frames - 1, a + 1), at = places[a].map((v, k) => v + (places[b][k] - v) * (x - a)), { yaw } = player.spot, cos = Math.cos(yaw), sin = Math.sin(yaw), positions: number[] = [], normals: number[] = []
      for (const { n, corners } of CUBE) for (const c of corners) { const q = c.map((v, k) => (v * s[k]) / 2 + at[k]); positions.push(q[0] * cos + q[2] * sin + player.spot.x, q[1], q[2] * cos - q[0] * sin + player.spot.z); normals.push(n[0] * cos + n[2] * sin, n[1], n[2] * cos - n[0] * sin) }
      mesh(Float32Array.from(positions), CUBE.flatMap((_, k) => [0, 1, 2, 0, 2, 3].map((v) => v + k * 4)), Float32Array.from(normals), (_, k) => [0.42, 0.24, 0.09][k])
    })
    const rgb = new Uint8Array(width * height * 3), code = (v: number) => { const t = v / (1 + 0.16 * v); return 255 * Math.min(1, t <= 0.0031308 ? t * 12.92 : 1.055 * t ** (1 / 2.4) - 0.055) }
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let k = 0; k < 3; k++) {
      let sum = 0
      for (let j = 0; j < 4; j++) {
        const at = (y * 2 + (j >> 1)) * W + x * 2 + (j & 1), up = f[1] + (u[1] * (H / 2 - y * 2 - (j >> 1))) / zoom
        sum += depth[at] ? picture[at * 3 + k] : up > 0 ? sky[k] : (floor[k] + (sky[k] - floor[k]) * Math.min(1, Math.exp(up * 26) * 0.9)) * (shade[at] ? 0.45 : 1)
      }
      rgb[(y * width + x) * 3 + k] = code(sum / 4)
    }
    return rgb
  }
}

if (!isMainThread) {
  const draw = painter()
  parentPort!.on('message', (i: number) => { const rgb = draw(i / FPS); parentPort!.postMessage({ i, rgb }, [rgb.buffer as ArrayBuffer]) })
} else if (out.endsWith('.png')) writePng(out, size.width, size.height, painter()(+amount))
else {
  const count = Math.round(+amount * FPS), ffmpeg = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${size.width}x${size.height}`, '-r', `${FPS}`, '-i', '-', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] }), done = new Promise((ok) => ffmpeg.on('exit', ok))
  // whoever is free takes the next frame, and they are written in order
  const ready = new Map<number, Uint8Array>()
  let next = 0, written = 0
  await new Promise<void>((ok, fail) => {
    for (let w = 0; w < WORKERS; w++) {
      const worker = new Worker(new URL(import.meta.url), { workerData: { args } }), go = () => (next < count ? worker.postMessage(next++) : void worker.terminate())
      worker.on('error', fail).on('message', ({ i, rgb }: { i: number; rgb: Uint8Array }) => { ready.set(i, rgb); while (ready.has(written)) { ffmpeg.stdin.write(ready.get(written)); ready.delete(written++) } if (written === count) ok(); go() })
      go()
    }
  })
  ffmpeg.stdin.end()
  if (await done) throw new Error('ffmpeg failed')
}
