/** Clay pictures of several people at once, from Node, each on their own spot. */
import { spawnSync } from 'node:child_process'
import type { Frame } from '../src/motion/mover.ts'
import type { Person } from '../src/person/person.ts'
import type { Picture, PreviewMesh } from './preview/raster.ts'
import { clay, figure as body } from './preview/subjects/learned.ts'

export interface Spot { x: number; z: number; turn: number }

/** The skin of one person in a pose, turned and carried to their spot. */
export function figure(person: Person, spot: Spot, shade = 1) {
  const { pose } = body(person), sin = Math.sin(spot.turn), cos = Math.cos(spot.turn)
  return (frame: Frame): PreviewMesh[] => {
    const { positions } = pose(frame.pose)
    for (let i = 0; i < positions.length; i += 3) {
      const [x, z] = [positions[i], positions[i + 2]]
      positions[i] = spot.x + x * cos + z * sin
      positions[i + 2] = spot.z - x * sin + z * cos
    }
    return clay(positions).map((m) => ({ ...m, colors: m.colors!.map((c) => c * shade) }))
  }
}

export function ball(x: number, y: number, z: number, radius = 0.11): PreviewMesh {
  const positions: number[] = [], indices: number[] = []
  const rows = 10, columns = 16
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= columns; j++) {
    const a = (i / rows) * Math.PI, b = (j / columns) * Math.PI * 2
    positions.push(x + radius * Math.sin(a) * Math.cos(b), y + radius * Math.cos(a), z + radius * Math.sin(a) * Math.sin(b))
    if (i < rows && j < columns) {
      const k = i * (columns + 1) + j
      indices.push(k, k + 1, k + columns + 1, k + 1, k + columns + 2, k + columns + 1)
    }
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices), colors: new Float32Array(Array.from({ length: positions.length / 3 }, () => [0.55, 0.16, 0.08]).flat()) }
}

export function film(file: string, pictures: Picture[], fps: number) {
  const width = pictures[0].width & ~1, height = pictures[0].height & ~1
  const frames = pictures.map((p) => {
    const out = Buffer.alloc(width * height * 3)
    for (let y = 0; y < height; y++) out.set(p.rgb.subarray(y * p.width * 3, (y * p.width + width) * 3), y * width * 3)
    return out
  })
  const done = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${width}x${height}`, '-r', String(fps), '-i', '-', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', file], { input: Buffer.concat(frames), maxBuffer: 1 << 30 })
  if (done.status !== 0) throw new Error(String(done.stderr || done.error))
}
