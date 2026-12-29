/**
 * The film: our engine and the movement learned from people, side by side, same person, same camera, normal speed.
 *   node tools/base-movimento/film.ts <scene> [--blind]     one scene  ->  out/base-movimento/film/<scene>.mp4
 *   node tools/base-movimento/film.ts --join a,b,c <name>   scenes one after the other  ->  out/base-movimento/<name>.mp4
 *   node tools/base-movimento/film.ts <scene> --strip <from> <step>   a dense strip of frames as one picture
 */
import { rotate } from '../../src/body/quat.ts'
import { spawn, spawnSync } from 'node:child_process'
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import type { Command, Frame } from '../../src/motion/mover.ts'
import { Mover } from '../../src/motion/mover.ts'
import type { PersonPatch } from '../../src/person/person.ts'
import { writePng } from '../preview/png.ts'
import { render, type Picture, type PreviewMesh } from '../preview/raster.ts'
import { label, sheet } from '../preview/sheet.ts'
import { someone } from './body.ts'
import type { Thing } from '../../src/motion/real/acting.ts'
import { drawOf } from '../../src/motion/real/gait.ts'
import { known, moves } from '../../src/motion/analyse.ts'
import { People } from '../../src/motion/real/people.ts'

const FPS = 30, W = 480, H = 620, OUT = 'out/base-movimento'

export interface Moving { command(c: Command): void; advance(dt: number): Frame; ground(x: number, z: number): number; props?: () => PreviewMesh[] }
interface Actor { patch: PersonPatch; seed?: number; aside?: number }
interface Scene {
  actors: Actor[]
  script: [number, Command][]
  from: number
  to: number
  views: { azimuth: number; span: number; high?: number }[]
  /** something our engine does not do: only the learned side is shown */
  act?: { at: number; kind: 'lift' | 'pick'; piece: number; thing: Thing; up?: boolean }
}
const MAN: PersonPatch = { sex: 1, age: 30, fat: 0.2, height: 1.78 }, WOMAN: PersonPatch = { sex: 0, age: 33, fat: 0.26, height: 1.66 }
// from the front means from the front: eight degrees aside already set the rear foot 4 cm over and made the feet cross
const SIDE = { azimuth: 82, span: 2.25 }, FRONT = { azimuth: 0, span: 2.25 }
export const SCENES: Record<string, Scene> = {
  'walk-side': { actors: [{ patch: MAN }], script: [[0, { action: 'walk' }]], from: 2.5, to: 7, views: [SIDE] },
  'walk-front': { actors: [{ patch: WOMAN, seed: 5 }], script: [[0, { action: 'walk' }]], from: 2.5, to: 7, views: [FRONT] },
  ages: {
    actors: [{ patch: MAN, aside: -0.72 }, { patch: { sex: 0, age: 45, fat: 0.33, height: 1.65 }, seed: 3, aside: 0 }, { patch: { sex: 1, age: 75, fat: 0.28, height: 1.7 }, seed: 8, aside: 0.72 }],
    // each at the speed they choose: the old one falls behind
    script: [[0, { action: 'walk' }]], from: 1.5, to: 6.5, views: [{ azimuth: 28, span: 3.7 }],
  },
  run: { actors: [{ patch: MAN }], script: [[0, { action: 'run' }]], from: 3.5, to: 7, views: [SIDE] },
  'run-front': { actors: [{ patch: WOMAN, seed: 5 }], script: [[0, { action: 'run' }]], from: 3.5, to: 6.5, views: [FRONT] },
  stop: { actors: [{ patch: MAN }], script: [[0, { action: 'run' }], [4, { action: 'stop' }]], from: 2.8, to: 7.6, views: [SIDE] },
}
/** A first step, a walk and a stop, seen from the side and from ahead, for five people. */
const GO: [number, Command][] = [[0.8, { action: 'walk' }], [4.6, { action: 'stop' }]]
const FIVE: [PersonPatch, number][] = [[MAN, 1], [{ sex: 0, age: 25, fat: 0.24, height: 1.6 }, 12], [{ sex: 0, age: 45, fat: 0.33, height: 1.65 }, 3], [{ sex: 1, age: 45, fat: 0.42, height: 1.72 }, 14], [{ sex: 1, age: 75, fat: 0.28, height: 1.7 }, 8]]
FIVE.forEach(([patch, seed], i) => {
  SCENES[`go${i + 1}`] = { actors: [{ patch, seed }], script: GO, from: 0.2, to: 8, views: [SIDE] }
  SCENES[`halt${i + 1}`] = { actors: [{ patch, seed }], script: [[0, { action: 'run' }], [4, { action: 'stop' }]], from: 2.8, to: 7.8, views: [SIDE] }
})
/** Five people who set off and stop together, each in their own way. */
SCENES.together = { actors: FIVE.map(([patch, seed], i) => ({ patch, seed, aside: (i - 2) * 0.68 })), script: [[0.8, { action: 'walk', speed: 1.2 }], [4.6, { action: 'stop' }]], from: 0.2, to: 8, views: [{ azimuth: 24, span: 4.7, high: 1 }] }
/** Part C: a crouch beside the one of the engine, then boxes and a ball, which the engine does not have. */
const SMALL = (): Thing => ({ size: [0.32, 0.24, 0.24], mass: 4, at: [0, 0, 0], yaw: 0, roll: 0 }), BIG = (): Thing => ({ ...SMALL(), size: [0.46, 0.34, 0.34], mass: 15 }), BALL = (): Thing => ({ ...SMALL(), size: [0.07, 0.07, 0.07], mass: 0.1, round: true })
for (const i of [0, 3]) SCENES[`crouch${i + 1}`] = { actors: [{ patch: FIVE[i][0], seed: FIVE[i][1] }], script: [[0.6, { action: 'crouch' }], [2.8, { action: 'stop' }]], from: 0.2, to: 5, views: [SIDE, { azimuth: 30, span: 2.25 }] }
const DONE: [string, number, NonNullable<Scene['act']>['kind'], number, () => Thing, number, boolean?][] = [
  ['lift-legs', 0, 'lift', 0, SMALL, 4.4], ['lift-back', 0, 'lift', 2, BIG, 4.4], ['lift-slow', 1, 'lift', 1, BIG, 6.2], ['lift-heavy', 3, 'lift', 3, SMALL, 4.4],
  ['shoulder-man', 0, 'lift', 2, BIG, 6, true], ['shoulder-woman', 1, 'lift', 0, SMALL, 6, true], ['shoulder-heavy', 3, 'lift', 2, BIG, 6, true], ['pick-man', 0, 'pick', 0, BALL, 4], ['pick-woman', 1, 'pick', 0, BALL, 4],
]
for (const [name, who, kind, piece, thing, to, up] of DONE) SCENES[name] = { actors: [{ patch: FIVE[who][0], seed: FIVE[who][1] }], script: [], from: 0.2, to, views: [{ ...SIDE, high: up ? 1.05 : undefined }, { azimuth: -38, span: 2.25, high: up ? 1.05 : undefined }], act: { at: 0.5, kind, piece, thing: thing(), up } }
/** Part E: a box from the floor, a walk with it in both hands, and a stop: a small one of 2 kg and a large one of 15. */
const LOADED: [string, PersonPatch, number, number][] = [['woman', { sex: 0, age: 33, fat: 0.28, height: 1.64 }, 5, 0], ['lean', { sex: 1, age: 28, fat: 0.13, height: 1.8 }, 1, 2], ['heavy', { sex: 1, age: 45, fat: 0.42, height: 1.72 }, 14, 3], ['short', { sex: 0, age: 25, fat: 0.2, height: 1.5 }, 12, 1], ['old', { sex: 1, age: 75, fat: 0.28, height: 1.7 }, 8, 1]]
for (const [who, patch, seed, piece] of LOADED) for (const kg of [2, 15]) SCENES[`carry-${who}-${kg}`] = {
  actors: [{ patch, seed }], script: [[1, { action: 'walk' }], [12.4, { action: 'stop' }]], from: 0.2, to: 15, views: [SIDE, { azimuth: -32, span: 2.25 }],
  act: { at: 0.4, kind: 'lift', piece, thing: { ...(kg === 2 ? SMALL() : BIG()), mass: kg } },
}
/** What the page does with all of it, one thing into the next, beside the engine alone. */
const PAGE: [PersonPatch, number][] = [[MAN, 1], [{ sex: 0, age: 25, fat: 0.2, height: 1.5 }, 12], [{ sex: 0, age: 68, fat: 0.33, height: 1.6 }, 3], [{ sex: 1, age: 45, fat: 0.42, height: 1.72 }, 14], [{ sex: 1, age: 75, fat: 0.28, height: 1.7 }, 8]]
PAGE.forEach(([patch, seed], i) => {
  const actors = [{ patch, seed }]
  SCENES[`page${i + 1}`] = { actors, script: [[0.8, { action: 'walk' }], [4.6, { action: 'stop' }]], from: 0.2, to: 7.6, views: [SIDE] }
  SCENES[`page${i + 1}-run`] = { actors, script: [[0.3, { action: 'walk' }], [3, { action: 'run' }], [6.4, { action: 'stop' }]], from: 2.6, to: 9.2, views: [SIDE] }
  SCENES[`page${i + 1}-slow`] = { actors, script: [[0.3, { action: 'run' }], [4, { action: 'walk' }]], from: 2.8, to: 7.8, views: [SIDE] }
  SCENES[`page${i + 1}-crouch`] = { actors, script: [[0.3, { action: 'walk' }], [3, { action: 'crouch', depth: 1 }], [6.6, { action: 'walk' }]], from: 2.6, to: 11, views: [SIDE] }
  SCENES[`page${i + 1}-stairs`] = { actors, script: [[0.3, { action: 'walk' }], [2, { action: 'stairs', direction: 'up' }], [9, { action: 'stairs', direction: 'down' }], [14.5, { action: 'stop' }]], from: 2, to: 17, views: [SIDE] }
})
SCENES['page-old-stop'] = { actors: [{ patch: { sex: 0, age: 75, fat: 0.33, height: 1.6 } }], script: [[0.3, { action: 'run' }], [7, { action: 'stop' }]], from: 6.2, to: 9.6, views: [SIDE] }
/** Told of stairs in the middle of a run: they slow down before the first riser. */
;[1.78, 2].forEach((height, i) => (['up', 'down'] as const).forEach((direction) => (SCENES[`rush-${direction}${i + 1}`] = { actors: [{ patch: { ...MAN, height }, seed: 1 }], script: [[0, { action: 'run' }], [4, { action: 'stairs', direction }]], from: 3, to: 9.5, views: [{ ...SIDE, span: 2.7 }] })))
/** Part D: up six steps of 17 cm and down again, from the side and from ahead. */
FIVE.forEach(([patch, seed], i) => {
  for (const [way, script, from, to] of [['up', [[0.3, { action: 'stairs', direction: 'up' }]], 1, 8], ['down', [[0.3, { action: 'stairs', direction: 'down' }]], 1, 7.6]] as const)
    for (const [view, where] of [['', SIDE], ['-front', { ...FRONT, azimuth: way === 'up' ? 180 : 0 }]] as const) SCENES[`${way}${i + 1}${view}`] = { actors: [{ patch, seed }], script: script as unknown as [number, Command][], from, to, views: [where] }
})
/** Five people for the blind critics, both sides at the same speed: the one people of that age choose. */
const JUDGED: [PersonPatch, number, number][] = [[MAN, 1.28, 1], [{ sex: 0, age: 25, fat: 0.24, height: 1.6 }, 1.28, 12], [{ sex: 0, age: 45, fat: 0.33, height: 1.65 }, 1.2, 3], [{ sex: 1, age: 45, fat: 0.42, height: 1.72 }, 1.15, 14], [{ sex: 1, age: 75, fat: 0.28, height: 1.7 }, 1.1, 8]]
JUDGED.forEach(([patch, speed, seed], i) => {
  for (const [view, where] of [['side', SIDE], ['front', FRONT]] as const) SCENES[`p${i + 1}-${view}`] = { actors: [{ patch, seed }], script: [[0, { action: 'walk', speed }]], from: 3, to: 7, views: [where] }
})

function floorMesh(ground: (x: number, z: number) => number, z0: number, wide: number): PreviewMesh {
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const quad = (points: number[][], shade: number) => {
    const n = positions.length / 3
    for (const p of points) (positions.push(...p), colors.push(shade, shade, shade * 1.02))
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3)
  }
  const step = 0.02, from = Math.floor((z0 - 2.6) / 0.5) * 0.5
  let level = ground(0, from), start = from
  const flat = (a: number, b: number, y: number) => {
    // slabs of half a metre, so that travel is seen
    for (let z = a; z < b - 1e-6; ) {
      const end = Math.min(b, (Math.floor(z / 0.5 + 1e-6) + 1) * 0.5)
      quad([[-wide, y - 0.002, z], [-wide, y - 0.002, end], [wide, y - 0.002, end], [wide, y - 0.002, z]], Math.round(z / 0.5 - 0.499) % 2 ? 0.5 : 0.56)
      if (y > 0.01) for (const x of [-wide, wide]) quad([[x, y - 0.002, z], [x, 0, z], [x, 0, end], [x, y - 0.002, end]], 0.36)
      z = end
    }
  }
  for (let z = from; z < from + 5.4; z += step) {
    const y = ground(0, z + step / 2)
    if (Math.abs(y - level) > 0.01) {
      flat(start, z, level)
      quad([[-wide, level, z], [wide, level, z], [wide, y, z], [-wide, y, z]], 0.42)
      start = z
      level = y
    }
  }
  flat(start, from + 5.4, level)
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices), colors: new Float32Array(colors), edges: new Uint32Array() }
}

/** A cardboard box with dark seams, or a ball. */
export function thingMesh(o: Thing): PreviewMesh {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [], c = Math.cos(o.yaw), s = Math.sin(o.yaw), cr = Math.cos(o.roll), sr = Math.sin(o.roll)
  const put = (x: number, y: number, z: number) => { if (o.turn) return void positions.push(...rotate(o.turn, [x, y, z]).map((v, k) => v + o.at[k])); const a = x * cr - y * sr, b = x * sr + y * cr; positions.push(o.at[0] + a * c + z * s, o.at[1] + b, o.at[2] - a * s + z * c) }
  const [w, h, d] = o.size.map((v) => v / 2)
  if (o.round) {
    const N = 14, M = 9
    for (let i = 0; i <= M; i++) for (let j = 0; j <= N; j++) { const u = (i / M) * Math.PI, v = (j / N) * 2 * Math.PI; put(w * Math.sin(u) * Math.cos(v), h * Math.cos(u), d * Math.sin(u) * Math.sin(v)); colors.push(0.72, 0.25, 0.12) }
    for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j, b = a + N + 1; indices.push(a, a + 1, b, a + 1, b + 1, b) }
  } else {
    const face = (at: (u: number, v: number) => [number, number, number]) => {
      const cut = [-1, -0.94, -0.06, 0.06, 0.94, 1]
      for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
        const n = positions.length / 3, tape = i === 2, edge = i === 0 || i === 4 || j === 0 || j === 4, k = tape ? 1.18 : edge ? 0.86 : 1
        for (const [u, v] of [[cut[i], cut[j]], [cut[i + 1], cut[j]], [cut[i + 1], cut[j + 1]], [cut[i], cut[j + 1]]]) put(...at(u, v)), colors.push(0.5 * k, 0.36 * k, 0.22 * k)
        indices.push(n, n + 1, n + 2, n, n + 2, n + 3)
      }
    }
    face((u, v) => [u * w, v * h, d]), face((u, v) => [-u * w, v * h, -d]), face((u, v) => [w, v * h, -u * d]), face((u, v) => [-w, v * h, u * d]), face((u, v) => [u * w, h, -v * d]), face((u, v) => [u * w, -h, v * d])
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices), colors: new Float32Array(colors), edges: new Uint32Array() }
}

export type Performer = 'engine' | 'learned' | 'page'
export function performer(kind: Performer, who: ReturnType<typeof someone>, seed: number): Moving {
  if (kind === 'engine') return new Mover(who.rig, who.person)
  if (kind === 'page') return moves(who.rig, who.person)
  return new People(who.rig, who.person, known, drawOf(seed))
}

/** Pictures of one scene, one row of views for each side. */
export function* play(name: string, kinds: Performer[], times?: number[], size: [number, number] = [W, H]): Generator<Picture[]> {
  const scene = SCENES[name]
  const people = scene.actors.map((a) => someone(a.patch, a.seed ?? 1))
  const sides = kinds.map((k) => ({ next: 0, all: scene.actors.map((a, i) => ({ who: people[i], aside: a.aside ?? 0, m: performer(k, people[i], a.seed ?? 1), f: undefined as Frame | undefined })) }))
  const { act } = scene
  if (act) for (const a of sides.flatMap((side) => side.all)) {
    if (!(a.m instanceof People)) throw new Error('our engine does not do this')
    a.m.only = { piece: act.piece }
    a.m.advance(1 / 60)
    a.m.prepare(act.kind, act.thing, act.up)
    Object.assign(a.m, { props: () => [thingMesh(act.thing)] })
  }
  const end = times ? times.at(-1)! : scene.to
  let shot = 0
  const camera = kinds.map(() => undefined as [number, number] | undefined)
  for (let i = 1; i <= Math.round(end * 60); i++) {
    for (const side of sides) {
      while (side.next < scene.script.length && scene.script[side.next][0] <= (i - 1) / 60 + 1e-9) {
        for (const a of side.all) a.m.command(scene.script[side.next][1])
        side.next++
      }
      if (act && i === Math.round(act.at * 60)) for (const a of side.all) (a.m as People).act(), ((a.m as People).only = undefined)
      for (const a of side.all) a.f = a.m.advance(1 / 60)
    }
    const t = i / 60
    if (times ? shot >= times.length || t < times[shot] - 1e-6 : t <= scene.from || i % 2) continue
    shot++
    yield sides.flatMap((side, s) => {
      const z = side.all.reduce((sum, a) => sum + a.f!.com[2], 0) / side.all.length, y = side.all[0].m.ground(0, z)
      // the camera follows gently, so that no jerk of the body hides in it
      const c = (camera[s] = camera[s] && !times ? [camera[s]![0] + (z - camera[s]![0]) * 0.35, camera[s]![1] + (y - camera[s]![1]) * 0.05] : [z, y])
      const near = side.all.flatMap((a) => a.who.mesh(a.f!.pose, a.aside))
      const meshes = [...near, ...side.all.flatMap((a) => a.m.props?.() ?? []), floorMesh((x, at) => side.all[0].m.ground(x, at), c[0], side.all.length > 1 ? 1.5 : 0.8)]
      return scene.views.map((v) => render(meshes, { azimuth: v.azimuth, elevation: 7, target: [0, c[1] + (v.high ?? v.span * 0.41), c[0]], span: v.span }, { width: size[0], height: size[1], supersample: 2, floor: false }))
    })
  }
}

const run = (args: string[]) => {
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { encoding: 'utf8' })
  if (r.status) throw new Error(r.stderr)
}
const NAMES: Record<string, string> = { engine: 'OUR ENGINE', learned: 'LEARNED FROM PEOPLE', page: 'THE PAGE NOW' }

if (import.meta.main) {
  const args = process.argv.slice(2)
  mkdirSync(`${OUT}/film`, { recursive: true })
  if (args[0] === '--join') {
    const list = args[1].split(',').map((n) => `file 'film/${n}.mp4'`).join('\n')
    writeFileSync(`${OUT}/${args[2]}.txt`, list)
    run(['-f', 'concat', '-safe', '0', '-i', `${OUT}/${args[2]}.txt`, '-c', 'copy', `${OUT}/${args[2]}.mp4`])
  } else if (args[1] === '--strip') {
    const from = +args[2], step = +args[3], times = Array.from({ length: +(args[4] ?? 10) }, (_, i) => from + i * step), rows: Picture[][] = []
    for (const shots of play(args[0], SCENES[args[0]].act ? ['learned'] : ['engine', args[0].startsWith('page') ? 'page' : 'learned'], times, [200, 320])) shots.forEach((p, i) => (rows[i] ??= []).push(p))
    const s = sheet(rows)
    writePng(`${OUT}/strip-${args[0]}.png`, s.width, s.height, s.rgb)
  } else if (args[1] === '--judge') {
    // two pictures of 32 moments, 15 a second: two whole strides. Which side is A comes from SHUFFLE and is told to nobody
    const s0 = SCENES[args[0]], swap = [...args[0]].reduce((h, c) => (Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0), (+(process.env.SHUFFLE ?? 7) * 2654435761) >>> 0) % 7 < 3.5
    const kinds: Performer[] = swap ? ['learned', 'engine'] : ['engine', 'learned'], grid: Picture[][][] = [[], []]
    let n = 0
    for (const shots of play(args[0], kinds, Array.from({ length: 32 }, (_, i) => s0.from + i / 15), [230, 300])) {
      shots.forEach((p, i) => (grid[i][Math.floor(n / 8)] ??= []).push(p))
      n++
    }
    mkdirSync('out/blind', { recursive: true })
    grid.forEach((rows, i) => { const s = sheet(rows); writePng(`out/blind/${args[0]}-${'AB'[i]}.png`, s.width, s.height, s.rgb) })
    appendFileSync(`${OUT}/key.txt`, `${args[0]} SHUFFLE ${process.env.SHUFFLE} learned=${swap ? 'A' : 'B'}\n`)
  } else {
    // --alone: without our engine beside it. --blind: no names, and the sides swapped where the letters of the scene say so
    const blind = args.includes('--blind'), swap = blind && [...args[0]].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, +(process.env.SHUFFLE ?? 7)) % 2 === 1
    const ours: Performer = args[0].startsWith('page') ? 'page' : 'learned', kinds: Performer[] = SCENES[args[0]].act ? ['learned'] : args.includes('--alone') ? [ours] : swap ? [ours, 'engine'] : ['engine', ours]
    let out: ReturnType<typeof spawn> | undefined
    for (const shots of play(args[0], kinds)) {
      shots.forEach((p, i) => label(p, blind ? 'AB'[i] : process.env.LABEL ?? NAMES[kinds[Math.floor((i * kinds.length) / shots.length)]], 14, 14, 3))
      if (!blind) shots.slice(0, 1).forEach((p) => label(p, args[0].replace('-', ' '), 14, p.height - 30, 3))
      const s = sheet([shots])
      out ??= spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${s.width}x${s.height}`, '-r', `${FPS}`, '-i', '-', '-c:v', 'libx264', '-threads', '1', '-crf', '19', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${OUT}/film/${args[0]}${blind ? '-blind' : ''}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] })
      if (!out.stdin!.write(s.rgb)) await new Promise((r) => out!.stdin!.once('drain', r))
    }
    out!.stdin!.end()
    await new Promise((r) => out!.on('close', r))
  }
}
