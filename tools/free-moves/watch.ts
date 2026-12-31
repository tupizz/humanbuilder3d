/** Two fixed views of the same clock, from order to rest. The preview uses our learned skin in clay. */
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { forward } from '../../src/body/pose.ts'
import { inverse, rotate } from '../../src/body/quat.ts'
import { bone } from '../../src/body/skeleton.ts'
import { createGaze } from '../../src/head/gaze.ts'
import { Mind, placeOf } from '../../src/human/mind.ts'
import { here } from '../../src/motion/analyse.ts'
import { add, sub, type Vec3 } from '../../src/person/vec.ts'
import { vertexNormals } from '../../src/person/part.ts'
import { turnHead } from '../../src/viewer/person/presence.ts'
import { writePng } from '../preview/png.ts'
import { sheet, label } from '../preview/sheet.ts'
import { clay, DATA, figure } from '../preview/subjects/learned.ts'
import { sample, subject as runner } from './check.ts'
import { film, views } from './film.ts'

const name = process.argv[2], close = name === 'close'
const action = close ? 'talk' : name, still = process.argv[3] === 'sheet'
const audit = process.argv[3] === 'contacts' ? (await import('./clothing.ts')).sensor : undefined
const checking = process.argv[3] === 'poses'
const hashes: string[][] = []
const traces: { seed: number; count: number; hits: { tick: number; hand: number; skin: number; shirt: number; trousers: number }[] }[] = []
const live = action === 'talk' ? 30 : action === 'wave' ? 4 : action === 'walk' ? 7 : 4
const end = 30 + live * 60, frames = end + (action === 'walk' ? 270 : 120)
const actors = (action === 'talk' ? [sample[4], sample[13]] : action === 'wave' ? [runner, sample[8]] : [runner]).map((p, i) => {
  const body = figure(p), { rest } = body, head = bone('head'), pivot = rest[head]
  const check = audit?.(body), trace: typeof traces[number] = { seed: p.seed, count: 0, hits: [] }
  traces.push(trace)
  const materials = clay(body.joined.positions)
  const gaze = createGaze(p.seed, { eyes: [rest[bone('eye_l')], rest[bone('eye_r')]], pivot })
  const mind = new Mind(p, body.measures, {}, here)
  const to: Vec3 = [2.6, 1.6, 4]
  return (tick: number, show: boolean) => {
    if (tick === 30) {
      if (action === 'wave') mind.do('wave', { width: i, side: i ? 'left' : 'right' })
      else if (action === 'walk') mind.do('wave', { width: 1, speed: 1.31 })
      else if (action === 'point') mind.do('point', { to })
      else if (action === 'talk') mind.do('talk', { turn: i })
      else throw new Error('Choose wave, walk, point or talk')
    }
    if (tick === end) mind.do('stop', {})
    if (action === 'point' && tick > 125 && tick < 210) to[1] -= 0.01
    mind.tick()
    const pose = mind.pose(1).pose, { position, rotation } = forward(rest, pose)
    const target = mind.pointing
    const finger = target && add(pivot, rotate(inverse(rotation[head]), sub(mind.inside(placeOf(target)), position[head])))
    const look = gaze.advance(1 / 60, { finger })
    if (checking) {
      // Hash every local joint, root translation and final gaze in binary, including signed zeros.
      const numbers = [...pose.translation, ...pose.rotations.flat(), ...turnHead(pose.rotations, look.head).flat(),
        ...look.eyes.flatMap(e => [e.yaw, e.pitch]), look.shut]
      if (!numbers.every(Number.isFinite)) throw new Error('Invalid pose at ' + tick)
      const sum = createHash('sha256').update(new Float64Array(numbers)).digest('hex')
      ;(hashes[tick] ??= []).push(sum)
    }
    if (check) {
      const world = forward(rest, { rotations: turnHead(pose.rotations, look.head), translation: pose.translation })
      check(world).forEach((depths, hand) => {
        if (Math.max(depths.skin, depths.shirt, depths.trousers) > 0) trace.hits.push({ tick, hand, ...depths })
      })
      trace.count++
    }
    if (!show) return []
    const [x, y, z] = pose.translation
    const at = { rotations: turnHead(pose.rotations, look.head), translation: [x, y, z - mind.at[2]] as Vec3 }
    const title = action === 'wave' ? i ? 'broad' : 'small' : action === 'talk' ? i ? 'b' : 'a' : action
    const { positions } = body.pose(at), normals = vertexNormals(positions, DATA.worn.indices)
    const viewsOf = views(materials.map(m => ({ ...m, positions, normals })), p.height * (action === 'wave' ? 1.09 : 1),
      close ? 0.08 : 0, title, close ? 484 : action === 'walk' ? 308 : 252, close ? 360 : 332, close)
    label(viewsOf[1], (tick / 60).toFixed(2), 8, 8, 2)
    return viewsOf
  }
})
const frame = (tick: number, show = true) => actors.flatMap(takes => takes(tick, show))
if (checking) {
  for (let i = 0; i < frames; i++) frame(i, false)
  const path = process.argv[4] ?? 'out/pr'
  mkdirSync(path, { recursive: true })
  writeFileSync(path + '/' + action + '-poses.json', JSON.stringify({ action, fps: 60, hashes }))
} else if (audit) {
  for (let i = 0; i < frames; i++) frame(i, false)
  mkdirSync('out/pr', { recursive: true })
  writeFileSync('out/pr/' + action + '-contacts.json', JSON.stringify({ action, fps: 60, traces }))
  if (traces.some(t => t.hits.length)) throw new Error('Hand contact in ' + action)
} else if (still) {
  const rows = []
  for (let i = 0; i <= 246; i++) {
    const pictures = frame(i, [60, 97, 121, 153, 204].includes(i))
    if (pictures.length) rows.push(pictures)
  }
  const p = sheet(rows)
  writePng('out/' + action + '.png', p.width, p.height, p.rgb)
} else {
  const start = Number(process.argv[3] ?? 0), count = Math.min(frames - start, Number(process.argv[4] ?? frames))
  for (let i = 0; i < start; i++) frame(i, false)
  await film(name + (process.argv[3] ? '-' + start : ''), count, i => sheet([frame(i + start)]))
}
