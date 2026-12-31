/** CPU preview. One input pose per tick, two simultaneous views, no interpolated frames. */
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { render, type PreviewMesh, type Picture } from '../preview/raster.ts'
import { sheet, label } from '../preview/sheet.ts'
import { writePng } from '../preview/png.ts'
import { clay, figure } from '../preview/subjects/learned.ts'
import { known, mobile, moves } from '../../src/motion/analyse.ts'
import { Known } from '../../src/motion/real/known.ts'
import { runner } from './run.ts'
import { createRig } from '../../src/motion/solver.ts'

export async function film(name: string, count: number, frame: (i: number) => Picture) {
  mkdirSync('out/pr', { recursive: true })
  const first = frame(0)
  const { width, height } = first
  const encoder = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${width}x${height}`, '-r', '60', '-i', '-', '-filter_threads', '1', '-c:v', 'libx264', '-threads', '2', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `out/pr/${name}.mp4`], { stdio: ['pipe', 'ignore', 'inherit'] })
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

export function views(meshes: PreviewMesh[], height: number, z: number, title: string, width = 284, pixels = 416) {
  const pair = [0, -90].map(azimuth => render(meshes, { azimuth, elevation: 4, target: [0, height * 0.52, z], span: height * 1.22 }, { width, height: pixels, supersample: 1 }))
  label(pair[0], title, 8, 8, 2)
  return pair
}

if (import.meta.main) {
  const body = figure(runner), rig = createRig(body.measures)
  const trial = mobile(Known.running(known.curves))
  const runners = [moves, trial].map(make => make(rig, runner))
  const { compare } = await import('./compare.ts')
  runners.push(compare(process.argv[5] ?? '/trabalho/clipes-livres', rig, runner))
  const start = Number(process.argv[3] ?? 0), count = Number(process.argv[4] ?? 14 * 60)
  const advance = (i: number) => runners.map(one => {
    if (i === 30) one.command({ action: 'run', speed: 3.5 })
    if (i === 480) one.command({ action: 'stop' })
    return one.advance(1 / 60)
  })
  for (let i = 0; i < start; i++) advance(i)
  await film(process.argv[2] ?? 'run', count, n => sheet([advance(n + start).flatMap((f, index) => {
    const [x, y, z] = f.pose.translation
    const pair = views(clay(body.pose({ ...f.pose, translation: [x, y, z - f.com[2]] }).positions), runner.height, 0, ['current', 'fukuchi', 'rocketbox arms'][index], 228, 320)
    label(pair[1], ((n + start) / 60).toFixed(2), 8, 8, 2)
    return pair
  })]))
}
