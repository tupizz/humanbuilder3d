/** CPU preview. One input pose per tick, two simultaneous views, no interpolated frames. */
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { render, type PreviewMesh, type Picture } from '../preview/raster.ts'
import { label } from '../preview/sheet.ts'
import { writePng } from '../preview/png.ts'
export async function film(name: string, count: number, frame: (i: number) => Picture, fps = 60) {
  mkdirSync('out/pr', { recursive: true })
  const first = frame(0)
  const { width, height } = first
  const encoder = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${width}x${height}`, '-r', String(fps), '-i', '-', '-filter_threads', '1', '-c:v', 'libx264', '-threads', name.startsWith('close') ? '1' : '2', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `out/pr/${name}.mp4`], { stdio: ['pipe', 'ignore', 'inherit'] })
  const done = once(encoder, 'close')
  try {
    for (let i = 0; i < count; i++) {
      const p = i ? frame(i) : first
      if (i === Math.round(count * 0.48)) writePng(`out/pr/${name}.png`, width, height, p.rgb)
      if (!encoder.stdin.write(p.rgb)) await once(encoder.stdin, 'drain')
    }
  } finally {
    encoder.stdin.end()
    if ((await done)[0] !== 0) throw new Error('Video encoding failed')
  }
}

export function views(meshes: PreviewMesh[], height: number, z: number, title: string, width = 284, pixels = 416, close = false) {
  const span = height * (close ? 0.66 : 1.22)
  if (close) {
    const range = (width / 2 - 8) * span / pixels
    const positions = meshes[0].positions
    for (let i = 0; i < positions.length; i += 3) {
      if (Math.max(Math.abs(positions[i]), Math.abs(positions[i + 2] - z)) > range) throw new Error('Clipped close-up')
    }
  }
  const pair = [0, -90].map(azimuth => render(meshes, { azimuth, elevation: 4, target: [0, height * (close ? 0.746 : 0.52), z], span }, { width, height: pixels, supersample: 1 }))
  label(pair[0], title, 8, 8, 2)
  return pair
}
