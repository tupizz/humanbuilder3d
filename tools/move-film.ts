/**
 * Films and plots of the movements, from the Node preview, into out/move/.
 *   node tools/move-film.ts [people,..] [scenarios,..] [--plots]
 * Each film shows side, front and three-quarter views at 20 frames a second.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { clay } from '../src/body/preview.ts'
import { buildBody } from '../src/body/build.ts'
import { correctiveWeights, computeCorrectives } from '../src/body/correctives.ts'
import { headStandin } from '../src/body/headStandin.ts'
import { skin, skinMatrices } from '../src/body/pose.ts'
import { neighbours } from '../src/body/smooth.ts'
import { groundForce, record, type Moment } from '../src/motion/analyse.ts'
import { runCycle, sampleCurve, stairCycle, walkCycle, type Cycle } from '../src/motion/curves.ts'
import { PEOPLE, SCENARIOS, type PersonName, type ScenarioName } from '../src/motion/scenarios.ts'
import { createRig } from '../src/motion/solver.ts'
import { joinPerson } from '../src/person/join.ts'
import { measure } from '../src/person/measure.ts'
import { createPerson } from '../src/person/person.ts'
import { writePng } from './preview/png.ts'
import { render, type Picture, type PreviewMesh } from './preview/raster.ts'
import { label, sheet } from './preview/sheet.ts'

const FPS = 20
const OUT = 'out/move'

/** The floor as a strip along the way of travel, striped so that travel is seen, with its stairs. */
function terrain(ground: (x: number, z: number) => number, from: number, to: number): PreviewMesh {
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const quad = (points: number[][], shade: number) => {
    const n = positions.length / 3
    for (const p of points) (positions.push(...p), colors.push(shade, shade, shade * 1.03))
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3)
  }
  const w = 0.9, step = 0.02
  let level = ground(0, from)
  for (let z = from; z < to; z += step) {
    const y = ground(0, z + step / 2)
    const shade = Math.floor(z / 0.5) % 2 ? 0.55 : 0.64
    if (Math.abs(y - level) > 0.01) quad([[-w, level, z], [w, level, z], [w, y, z], [-w, y, z]], 0.4)
    quad([[-w, y - 0.002, z], [-w, y - 0.002, z + step], [w, y - 0.002, z + step], [w, y - 0.002, z]], shade)
    // sides, so that a flight reads as solid from the side
    for (const x of [-w, w]) quad([[x, y - 0.002, z], [x, y - 0.3, z], [x, y - 0.3, z + step], [x, y - 0.002, z + step]], 0.34)
    level = y
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices), colors: new Float32Array(colors), edges: new Uint32Array() }
}

function chart(title: string, series: { values: number[]; color: number[]; band?: number[] }[], width: number, height: number, range?: [number, number]): Picture {
  const rgb = new Uint8Array(width * height * 3).fill(255)
  const all = series.flatMap((s) => (s.band ? s.values.flatMap((v, i) => [v, v - s.band![i], v + s.band![i]]) : s.values))
  const [low, high] = range ?? [Math.min(...all), Math.max(...all)]
  const x = (i: number, n: number) => Math.round(36 + (i / Math.max(1, n - 1)) * (width - 44))
  const y = (v: number) => Math.round(height - 8 - ((v - low) / (high - low || 1)) * (height - 30))
  const dot = (px: number, py: number, color: number[]) => {
    if (px >= 0 && py >= 0 && px < width && py < height) rgb.set(color, (py * width + px) * 3)
  }
  for (let k = 0; k <= 4; k++) {
    const v = low + ((high - low) * k) / 4
    for (let px = 36; px < width - 8; px += 2) dot(px, y(v), [210, 210, 214])
  }
  for (const s of series) {
    if (s.band) for (let i = 0; i < s.values.length; i++) for (let py = y(s.values[i] + s.band[i]); py <= y(s.values[i] - s.band[i]); py++) for (let px = x(i, s.values.length); px < x(i + 1, s.values.length); px++) dot(px, py, [214, 228, 214])
  }
  for (const s of series)
    for (let i = 1; i < s.values.length; i++) {
      const x0 = x(i - 1, s.values.length), x1 = x(i, s.values.length), y0 = y(s.values[i - 1]), y1 = y(s.values[i])
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1)
      for (let k = 0; k <= n; k++) for (const d of [0, 1]) dot(Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n) + d, s.color)
    }
  const picture = { width, height, rgb }
  label(picture, title, 6, 6, 2)
  label(picture, high.toFixed(1), 2, 18, 1)
  label(picture, low.toFixed(1), 2, height - 10, 1)
  return picture
}

function plots(rig: ReturnType<typeof createRig>, moments: Moment[] & { mover: { ground(x: number, z: number): number; runSpeed: number } }, path: string) {
  const force = groundForce(rig, moments)
  const w = 1400, h = 190
  const red = [200, 60, 40], blue = [40, 90, 200], black = [30, 30, 30]
  const pad = (v: number[]) => [v[0], v[0], v[0], ...v, v.at(-1)!, v.at(-1)!, v.at(-1)!]
  /** the measured mean of whatever the person is doing at each moment, and two standard deviations of it */
  const measured = (key: 'thigh' | 'knee' | 'ankle') => {
    const mean: number[] = [], band: number[] = []
    for (const { frame } of moments) {
      const step = frame.step.l
      let cycle: Cycle | undefined
      if (frame.state === 'walk') cycle = walkCycle(Math.max(0.9, frame.speed))
      else if (frame.state === 'run') cycle = runCycle(frame.speed)
      else if (step.kind === 'up' || step.kind === 'down') cycle = stairCycle(step.kind, step.riser)
      mean.push(cycle ? sampleCurve(cycle[key], frame.phase.l) : NaN)
      band.push(cycle ? 2 * sampleCurve(cycle[`${key}Sd`], frame.phase.l) : 0)
    }
    return { mean, band }
  }
  const joint = (key: 'thigh' | 'knee' | 'ankle') => {
    const values = moments.map((m) => m.leg.l[key])
    const { mean, band } = measured(key)
    return chart(`left ${key} deg - green is the measured mean and 2 sd`, [{ values: mean.map((v, i) => (Number.isNaN(v) ? values[i] : v)), color: [90, 140, 90], band }, { values, color: black }], w, h)
  }
  const rows = [
    chart('height of the centre of mass m', [{ values: moments.map((m) => m.frame.com[1]), color: black }], w, h),
    chart('ankle height m - left red, right blue', (['l', 'r'] as const).map((s) => ({ values: moments.map((m) => m.frame.feet[s].ankle[1]), color: s === 'l' ? red : blue })), w, h),
    joint('thigh'),
    joint('knee'),
    joint('ankle'),
    chart('force of the floor upwards / weight', [{ values: pad(force.map((f) => (f.contact ? f.up : 0))), color: black }], w, h, [-0.5, 3]),
  ]
  const s = sheet(rows.map((r) => [r]))
  writePng(path, s.width, s.height, s.rgb)
}

const [names = 'average', scenarios = Object.keys(SCENARIOS).join(), flag] = process.argv.slice(2)
mkdirSync(OUT, { recursive: true })
for (const name of names.split(',') as PersonName[]) {
  const person = createPerson(1, PEOPLE[name])
  const measures = measure(person)
  const rig = createRig(measures)
  const body = buildBody(person)
  const joined = joinPerson(body, headStandin(body.measures))
  const near = neighbours(Array.from({ length: body.indices.length / 3 }, (_, t) => [...body.indices.subarray(t * 3, t * 3 + 3)]), body.positions.length / 3)
  const morphs: Record<string, Float32Array> = {}
  const base = clay(body)
  for (const scenario of scenarios.split(',') as ScenarioName[]) {
    const { script, seconds } = SCENARIOS[scenario]
    const moments = record(rig, person, script, seconds)
    plots(rig, moments, `${OUT}/${name}-${scenario}-plots.png`)
    if (flag === '--plots') continue
    const ground = (x: number, z: number) => moments.mover.ground(x, z)
    const frames: Buffer[] = []
    let size = [0, 0]
    for (let i = 0; i < moments.length; i += 60 / FPS) {
      const { frame } = moments[i]
      const weights = correctiveWeights(frame.angles)
      const missing = Object.keys(weights).filter((n) => weights[n] > 0.001 && !morphs[n])
      if (missing.length) Object.assign(morphs, computeCorrectives(body, body.measures, near, missing))
      const shape = joined.positions.slice()
      for (const [n, delta] of Object.entries(morphs)) if (weights[n] > 0.001) for (let k = 0; k < delta.length; k++) shape[k] += delta[k] * weights[n]
      const positions = skin(shape, joined.skinIndex, joined.skinWeight, skinMatrices(rig.rest, frame.world))
      const meshes = base.map((m) => ({ ...m, positions, normals: undefined }))
      // the camera follows along the way of travel and rises with the floor, without the sway of the walk
      const level = (ground(0, frame.com[2] - 0.4) + ground(0, frame.com[2] + 0.4)) / 2
      // seen from ahead, the floor beyond the person would hide their legs on stairs: it is left out there
      const views = [90, 0, 35].map((azimuth) =>
        render([...meshes, terrain(ground, frame.com[2] - 2.5, azimuth === 90 ? frame.com[2] + 2.5 : frame.com[2] + 0.45)], { azimuth, elevation: 5, target: [0, level + person.height * 0.5, frame.com[2]], span: person.height * 1.16 }, { width: 300, height: 540, floor: false, supersample: 1 }),
      )
      const picture = sheet([views])
      label(picture, `${name} ${scenario} ${(i / 60).toFixed(2)}`, 8, 8, 2)
      size = [picture.width - (picture.width % 2), picture.height - (picture.height % 2)]
      const even = Buffer.alloc(size[0] * size[1] * 3)
      for (let y = 0; y < size[1]; y++) even.set(picture.rgb.subarray(y * picture.width * 3, y * picture.width * 3 + size[0] * 3), y * size[0] * 3)
      frames.push(even)
    }
    const file = `${OUT}/${name}-${scenario}.mp4`
    const done = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${size[0]}x${size[1]}`, '-r', String(FPS), '-i', '-', '-c:v', 'libx264', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', file], { input: Buffer.concat(frames), maxBuffer: 1 << 30 })
    if (done.status !== 0) throw new Error(String(done.stderr || done.error))
    console.log(file, `${frames.length} frames`)
  }
}
