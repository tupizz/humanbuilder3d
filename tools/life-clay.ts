/** The ball and the film file for pictures of several people at once, from Node. */
import { spawnSync } from 'node:child_process'
import { skinOf } from '../src/life/skin.ts'
import { fit, type Fit } from '../src/life/touch.ts'
import type { Picture, PreviewMesh } from './preview/raster.ts'
import { FOLDS, type Figure } from './preview/subjects/learned.ts'

export const fitted = ({ joined, rest, body }: Figure): Fit => fit(rest, skinOf(joined, rest, FOLDS, body.scale))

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
