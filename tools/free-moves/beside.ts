/** Plays each excerpt on our figure beside the line figure of its recording, on one clock, and measures how far the arms end up apart.
 * node tools/free-moves/beside.ts <folder with SHA256.txt> <folder with the reduced files> [film|sheet] [wave|talk|listen] */
import { Quaternion, Vector3 } from 'three'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { forward, type Pose, type World } from '../../src/body/pose.ts'
import { inverse, rotate, type Quat } from '../../src/body/quat.ts'
import { bone, BONES } from '../../src/body/skeleton.ts'
import { localRotations, type Angles, type Arm } from '../../src/body/joints.ts'
import { createGaze } from '../../src/head/gaze.ts'
import { Mind, placeOf } from '../../src/human/mind.ts'
import { here } from '../../src/motion/analyse.ts'
import { channels, type Request, type Take } from '../../src/motion/real/gesture.ts'
import { readGesture, type Action, type GestureFile } from '../../src/motion/real/gestureFile.ts'
import { deg } from '../../src/motion/real/legs.ts'
import { createRig } from '../../src/motion/solver.ts'
import { vertexNormals } from '../../src/person/part.ts'
import { createRng } from '../../src/person/rng.ts'
import { add, sub, type Vec3 } from '../../src/person/vec.ts'
import { turnHead } from '../../src/viewer/person/presence.ts'
import { writePng } from '../preview/png.ts'
import type { Picture } from '../preview/raster.ts'
import { label, sheet } from '../preview/sheet.ts'
import { clay, DATA, figure } from '../preview/subjects/learned.ts'
import { armAngles, chestAxes, type Limb } from './arms.ts'
import { posed, readBvh, type Recording } from './bvh.ts'
import { subject } from './check.ts'
import { film, views } from './film.ts'
import { draw, LEFT, RIGHT, TRUNK, type Stroke } from './lines.ts'
import { cut, originals, windows } from './people.ts'
import { quantile } from './pointing.ts'
import { samples } from './recorded.ts'

export const body = figure(subject), rig = createRig(body.measures)
const materials = clay(body.joined.positions), HEAD = bone('head')
/** Half a second of standing before each order. */
export const LEAD = 30

export interface Moment { pose: Pose; world: World }
/** What a page shows from the order on, one moment per sixtieth of a second, with only these takes to choose from. */
export function played(file: GestureFile, action: Action, order: object, seconds: number, stop = Infinity): Moment[] {
  const before = here.known!.gestures[action]
  here.known!.gestures[action] = file
  const mind = new Mind(subject, body.measures, {}, here), { rest } = body, pivot = rest[HEAD]
  const gaze = createGaze(subject.seed, { eyes: [rest[bone('eye_l')], rest[bone('eye_r')]], pivot }), out: Moment[] = []
  for (let i = 0; i < LEAD + seconds * 60; i++) {
    if (i === LEAD) mind.do(action as 'wave', order)
    if (i === LEAD + Math.round(stop * 60)) mind.do('stop', {})
    mind.tick()
    const { pose } = mind.pose(1), { position, rotation } = forward(rest, pose), to = mind.pointing
    const look = gaze.advance(1 / 60, { finger: to && add(pivot, rotate(inverse(rotation[HEAD]), sub(mind.inside(placeOf(to)), position[HEAD]))) })
    // The mind reuses its arrays from tick to tick.
    const whole: Pose = structuredClone({ rotations: turnHead(pose.rotations, look.head), translation: pose.translation })
    out.push({ pose: whole, world: forward(rest, whole) })
  }
  here.known!.gestures[action] = before
  return out
}
export function clayViews({ pose }: Moment, title: string, width: number, height: number): Picture[] {
  const { positions } = body.pose(pose), normals = vertexNormals(positions, DATA.worn.indices)
  return views(materials.map(m => ({ ...m, positions, normals })), subject.height * 1.09, 0, title, width, height)
}

/** The recorded person as lines, turned so that the pelvis of the first frame looks ahead. */
export function drawn(recording: Recording, title: string, width: number, height: number) {
  const first = posed(recording, recording.rows[0]), accad = first.has('LeftForeArm')
  const arm = accad ? ['Shoulder', 'Arm', 'ForeArm', 'Hand'] : ['Collar', 'Shoulder', 'Elbow', 'Wrist'], leg = accad ? ['UpLeg', 'Leg', 'Foot', 'ToeBase'] : ['Hip', 'Knee', 'Ankle', 'Toe']
  const spine = accad ? ['Hips', 'Spine', 'Spine1', 'Neck', 'Head'] : ['Hips', 'Chest', 'Chest2', 'Chest3', 'Chest4', 'Neck', 'Head']
  const l = first.get('Left' + leg[0])!.at, r = first.get('Right' + leg[0])!.at, yaw = Math.atan2(-(l[2] - r[2]), l[0] - r[0]) / deg
  const floor = Math.min(...['Left', 'Right'].map(s => first.get(s + leg[3])!.at[1])), tall = first.get('Head')!.at[1] - floor + 0.2, middle = first.get('Hips')!.at
  const ring = (at: Vec3, turn: Quat, side: boolean) => Array.from({ length: 17 }, (_, k): Vec3 => {
    const a = k * Math.PI / 8, x = 0.085 * Math.sin(a), y = 0.09 + 0.11 * Math.cos(a)
    return add(at, rotate(turn, side ? [0, y, 0.03 + x] : [x, y, 0.03]))
  })
  return (row: number[]): Picture[] => {
    const joints = posed(recording, row), at = (n: string) => joints.get(n)!.at, head = joints.get('Head')!
    const strokes: Stroke[] = [{ points: spine.map(at), colour: TRUNK, wide: 3 }, { points: ring(head.at, head.turn, false), colour: TRUNK }, { points: ring(head.at, head.turn, true), colour: TRUNK },
      { points: ([[0, 0.09, 0.115], [0, 0.07, 0.15], [0, 0.05, 0.11]] as Vec3[]).map(v => add(head.at, rotate(head.turn, v))), colour: TRUNK }]
    for (const [s, colour, sign] of [['Left', LEFT, 1], ['Right', RIGHT, -1]] as const) {
      const hand = joints.get(s + arm[3])!, palm = (x: number, z: number) => add(hand.at, rotate(hand.turn, [sign * x, 0, z]))
      strokes.push({ points: [at(spine.at(-3)!), ...arm.map(n => at(s + n))], colour, wide: 3 }, { points: [at('Hips'), ...leg.map(n => at(s + n))], colour, wide: 3 },
        // A flat palm and a thumb, only to show how the hand is turned. The recording has no fingers.
        { points: [hand.at, palm(0.08, 0.035), palm(0.17, 0.01), palm(0.08, -0.035), hand.at], colour, wide: 2 }, { points: [palm(0.02, 0.02), palm(0.07, 0.07)], colour, wide: 2 })
    }
    const pair = [0, -90].map(a => draw(strokes, { azimuth: yaw + a, target: [middle[0], floor + tall * 0.565, middle[2]], span: tall * 1.33, width, height }, floor))
    label(pair[0], title, 8, 8, 2)
    return pair
  }
}

const place = (w: World, name: string) => new Vector3(...w.position[bone(name)])
/** Read from where the joints are and not from the angles we asked for, by the same rule as the recordings. */
export function read(world: World) {
  const limb = (s: string): Limb => ({ shoulder: place(world, 'upperarm_' + s), elbow: place(world, 'lowerarm_' + s), wrist: place(world, 'hand_' + s), index: place(world, 'index_01_' + s), little: place(world, 'pinky_01_' + s) })
  const l = limb('l'), r = limb('r'), chest = new Quaternion(...world.rotation[bone('spine_03')])
  // The axes of the chest bone, which every arm angle of the figure is counted from.
  const [x, y, z] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(v => new Vector3(...v as Vec3).applyQuaternion(chest)), axes: ReturnType<typeof chestAxes> = { x, y, z }
  return { l: armAngles(1, l, axes), r: armAngles(-1, r, axes) }
}

/** The figure standing with exactly the angles of a row, without the player. */
function direct(row: number[], still: Moment): World {
  const arm = (first: number): Arm => Object.fromEntries(channels.map((k, j) => [k, row[first + j] * deg / 10]))
  const angles: Angles = { l: { arm: arm(0) }, r: { arm: arm(7) } }, changed = localRotations(rig.measures, angles)
  const arms = still.pose.rotations.map((q, i) => /upperarm|lowerarm|hand|thumb|index|middle|ring|pinky/.test(BONES[i]) ? changed[i] : q)
  return forward(body.rest, { rotations: arms, translation: still.pose.translation })
}

const orders: Record<Take['kind'], { action: Action; order: object }> = {
  wave: { action: 'wave', order: { width: 1, side: 'right' } }, talk: { action: 'talk', order: { turn: 0 } },
  listen: { action: 'talk', order: { turn: 1 } }, point: { action: 'point', order: {} },
}
/** The first turn of a conversation always lasts the same, whoever speaks. The take is stretched to it. */
const FIRST = createRng(76, 'gesture.turn').range(2.8, 4.25)

/** One take on our figure and the row of the recording that belongs to each moment. */
export function perform(take: Take, file: GestureFile) {
  const { action, order } = orders[take.kind], own = (take.body.length - 1) / take.fps, lasts = action === 'talk' ? FIRST : own
  const speaker = file.pieces.find(t => t.kind === 'talk')
  const only: GestureFile = { ...file, pieces: take.kind === 'listen' ? [take, speaker!] : [take] }
  const side = take.kind === 'wave' ? { side: take.side === 'l' ? 'left' : 'right' } : {}
  const moments = played(only, action, { ...order, ...side } satisfies Partial<Request> | object, lasts + 0.5)
  return { moments, lasts, row: (i: number) => Math.max(0, Math.min(1, (i + 1 - LEAD) / 60 / lasts)) * (take.body.length - 1) }
}

if (import.meta.main) {
  const [, , dir, data, mode, only] = process.argv, get = originals(dir), open = new Map<string, Recording>()
  const files = Object.fromEntries((['wave', 'talk'] as const).map(a => [a, readGesture(a, JSON.parse(readFileSync(join(data, a + '.json'), 'utf8')))])) as Record<'wave' | 'talk', GestureFile>
  const width = 220, height = 300
  mkdirSync('out/pr', { recursive: true })
  const lines: string[] = []
  const shows = windows.filter(w => !only || w.kind === only).map(w => {
    if (!open.has(w.file)) open.set(w.file, readBvh(get(w.file)))
    const file = files[w.kind === 'wave' ? 'wave' : 'talk'], take = file.pieces.find(t => t.id === w.name + '@' + w.from)!
    const part = cut(open.get(w.file)!, w), frames = samples(part), show = perform(take, file)
    if (w.kind !== 'listen') {
      const still = show.moments[LEAD - 1], errors: Record<string, number[]> = {}
      const note = (what: string, by: number) => (errors[what] ??= []).push(Math.abs(by) / deg)
      for (const s of ['l', 'r'] as const) {
        const gestures = Math.max(...frames.map(f => f.rise[s])) >= 0.2 && (w.kind === 'talk' || s === w.side)
        if (!gestures) continue
        frames.forEach((f, i) => {
          if (f.rise[s] < 0.2) return
          const a = read(direct(take.rows[i], still))[s]
          for (const k of ['elbow', 'wrist'] as const) note('data ' + k, a[k]! - f[s][k]!)
        })
        show.moments.forEach((m, i) => {
          const at = Math.round(show.row(i)), f = frames[at], t = (i + 1 - LEAD) / 60
          if (i < LEAD || t > show.lasts || f.rise[s] < 0.2) return
          const a = read(m.world)[s]
          for (const k of ['elbow', 'wrist'] as const) note('shown ' + k, a[k]! - f[s][k]!)
        })
      }
      lines.push([w.kind, take.id, ...Object.entries(errors).map(([k, v]) => `${k} ${quantile(v, 0.5).toFixed(1)}/${quantile(v, 0.9).toFixed(1)}/${Math.max(...v).toFixed(1)}`)].join('  '))
    }
    return { w, show, picture: drawn(part, w.name, width, height), rows: part.rows, fps: part.fps }
  })
  if (!mode) {
    console.log('degrees, median/90%/largest while the wrist is up')
    console.log(lines.join('\n'))
    writeFileSync('out/pr/beside.txt', lines.join('\n') + '\n')
  }
  const cell = ({ show, picture, rows, w }: typeof shows[number], i: number) => {
    const m = show.moments[Math.min(show.moments.length - 1, i)], pair = clayViews(m, w.kind + ' ON OURS', width, height)
    label(pair[1], Math.max(0, (i + 1 - LEAD) / 60).toFixed(2), 8, 8, 2)
    return [...picture(rows[Math.round(show.row(i))]), ...pair]
  }
  if (mode === 'sheet') for (const s of shows) {
    const count = 6, p = sheet(Array.from({ length: count }, (_, k) => cell(s, LEAD + Math.round((k + 0.5) / count * s.show.lasts * 60))))
    writePng(`out/look/beside-${s.w.name.replace(' ', '-')}.png`, p.width, p.height, p.rgb)
  }
  if (mode === 'film') {
    const order = shows.flatMap(s => Array.from({ length: Math.floor((s.show.moments.length - 15) / 2) }, (_, k) => [s, 15 + 2 * k] as const))
    await film('recording-' + (only ?? 'all'), order.length, i => sheet([cell(...order[i])]), 30)
  }
}
