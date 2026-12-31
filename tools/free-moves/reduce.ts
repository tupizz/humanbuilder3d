/** Offline arm angles in tenths of a degree. Keep no positions, hierarchy, skin, camera or actor. */
import { Euler, type Quaternion } from 'three'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { presentationHold, type PointMeasures, type Presentation, type Range } from '../../src/motion/real/point.ts'
import { channels, type Take } from '../../src/motion/real/gesture.ts'
import { deg, type Side } from '../../src/motion/real/legs.ts'
import { readArms, type Sample } from './fbx.ts'

export function reduce(id: string, kind: Take['kind'], side: Side, frames: Sample[], fps: number): Take {
  if (frames.length < 2 || !Number.isFinite(fps) || fps <= 0) throw new RangeError('Empty or untimed take')
  const rows = kind === 'listen' ? [] : frames.map(f => (['l', 'r'] as const).flatMap(s => channels.map(k => {
    const a = f[s][k] ?? 0
    if (!Number.isFinite(a)) throw new RangeError('Non-finite angle in ' + id)
    return Math.round(a / deg * 10)
  })))
  // Relative rotations cancel each file's choice of bone axes. Report the head in the
  // pelvis frame too, so the player can subtract whatever the chest actually contributed.
  const start = frames[0]
  const delta = (current: Quaternion, first: Quaternion) => {
    const e = new Euler().setFromQuaternion(current.clone().multiply(first.clone().invert()), 'YXZ')
    return [e.x, -e.z, e.y]
  }
  const lift = (s: Side) => Math.max(...frames.map(f => f.rise[s])) >= 0.2
  const left = lift('l'), right = lift('r')
  const body = frames.map(f => {
    const reach = f.reach[side].clone().sub(start.reach[side]).applyQuaternion(start.chest)
    const angles = [...delta(f.chest, start.chest), ...delta(f.head, start.head), Math.asin(Math.min(1, Math.max(-1, reach.z)))]
    const values = [...angles.map(a => Math.round(a / deg * 10)), left ? Math.round(f.rise.l * 1000) : 0, right ? Math.round(f.rise.r * 1000) : 0]
    if (!values.every(Number.isFinite)) throw new RangeError('Non-finite body sample in ' + id)
    return values
  })
  return { id, kind, side, fps, rows, body }
}

/** Time windows in the original takes, in seconds. Presentation stops at the extended arm. */
const windows: [file: string, kind: Take['kind'], side: Side, start: number, end: number][] = [
  ['m_wave_01', 'wave', 'r', 0, 2.8], ['f_wave_01', 'wave', 'r', 0.3, 3.2],
  ['f_gestic_presentation_left_01', 'point', 'l', 2, 4],
  ['m_gestic_listen_neutral_03', 'listen', 'l', 2.5, 5.5],
  ['m_gestic_listen_neutral_03', 'listen', 'l', 5.6, 9.2],
  ['m_gestic_listen_neutral_03', 'listen', 'l', 11.9, 14.5],
  ['m_gestic_listen_neutral_03', 'listen', 'l', 15, 18],
  ['m_gestic_listen_neutral_03', 'listen', 'l', 24.4, 27.9],
  ['m_gestic_talk_neutral_01', 'talk', 'r', 0, 4],
  ['m_gestic_talk_neutral_01', 'talk', 'l', 6, 9.6],
  ['m_gestic_talk_neutral_02', 'talk', 'l', 4.6, 7.1],
  ['m_gestic_talk_neutral_02', 'talk', 'r', 7, 10],
  ['m_gestic_talk_neutral_02', 'talk', 'r', 11, 14.7],
  ['f_gestic_talk_neutral_01', 'talk', 'r', 5, 10],
  ['f_gestic_talk_neutral_01', 'talk', 'r', 11, 14.5],
  ['m_gestic_talk_neutral_03', 'talk', 'l', 2, 6],
  ['f_gestic_talk_neutral_03', 'talk', 'l', 6, 10],
]

export function inputs(dir: string) {
  const hashes = readFileSync(join(dir, 'SHA256.txt'), 'utf8').trim().split('\n')
  return (name: string) => {
    const line = hashes.find(l => basename(l) === name + '.max.fbx')
    if (!line) throw new Error('No checksum for ' + name)
    const file = readFileSync(join(dir, line.slice(66)))
    if (createHash('sha256').update(file).digest('hex') !== line.slice(0, 64)) throw new Error('Checksum mismatch for ' + name)
    console.log(line)
    return file.buffer.slice(file.byteOffset, file.byteOffset + file.length)
  }
}

// Fixed animation choices from the presentation, not measured population ranges.
const fixed = (v: number): Range => [v, v, v]
export function calibrate(take: Take): PointMeasures {
  const presentation: Presentation = {
    duration: 0.78, elbowGain: 0.16, elbowLimits: [8, 20], rotationGain: 0.25,
    clavicleGain: 2.7, clavicleLimit: 10, chestGain: 0.65, chestLimit: 4, headLimit: 4,
  }
  const hold = presentationHold(presentation, take)
  return {
    headLead: fixed(0.42), rise: fixed(0.65), fall: fixed(0.7), curve: 'gentle',
    headShare: fixed(0.12), clearance: fixed(0), elbow: fixed(hold.elbow),
    clavicle: fixed(hold.clavicle), chest: fixed(hold.chest), presentation,
  }
}

if (import.meta.main) {
  const dir = process.argv[2], get = inputs(dir), takes = new Map<string, Sample[]>(), fps = 30
  const pieces = windows.map(([file, kind, side, a, b]) => {
    if (!takes.has(file)) takes.set(file, readArms(get(file), fps))
    const part = takes.get(file)!.slice(Math.round(a * fps), Math.round(b * fps) + 1)
    const take = reduce(file + '@' + a, kind, side, part, fps)
    if (kind === 'point') {
      // The two left presentations have the same duration. One reaches forward
      // with the arm, the other advances the collarbone and turns the chest.
      const name = 'm_gestic_presentation_left_01'
      const trunk = reduce(name + '@0', kind, side, readArms(get(name), fps).slice(0, part.length), fps)
      take.id += '+' + trunk.id
      take.body = trunk.body
    }
    return take
  })
  for (const action of ['wave', 'talk', 'point']) {
    const data = {
      source: 'Microsoft Rocketbox', origin: 'Capture unconfirmed', license: 'LICENSE-Rocketbox.txt',
      point: action === 'point' ? calibrate(pieces.find(t => t.kind === 'point')!) : undefined,
      pieces: pieces.filter(p => p.kind === action || (action === 'talk' && p.kind === 'listen')),
    }
    writeFileSync('src/motion/real/data/' + action + '.json', JSON.stringify(data) + '\n')
  }
}
