/** Offline arm angles in tenths of a degree. Keep no positions, hierarchy, skin, camera or actor. */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { channels, type Take } from '../../src/motion/real/gesture.ts'
import { deg, type Side } from '../../src/motion/real/legs.ts'
import { readArms, type Sample } from './fbx.ts'

export function reduce(id: string, kind: Take['kind'], side: Side, frames: Sample[], fps: number): Take {
  if (frames.length < 2 || !Number.isFinite(fps) || fps <= 0) throw new RangeError('Empty or untimed take')
  const rows = frames.map(f => (['l', 'r'] as const).flatMap(s => channels.map(k => {
    const a = f[s][k] ?? 0
    if (!Number.isFinite(a)) throw new RangeError('Non-finite angle in ' + id)
    return Math.round(a / deg * 10)
  })))
  return { id, kind, side, fps, rows }
}

/** Time windows in the original takes, in seconds. Presentation stops at the extended arm. */
const windows: [file: string, kind: Take['kind'], side: Side, start: number, end: number][] = [
  ['m_wave_01', 'wave', 'r', 0, 2.8], ['f_wave_01', 'wave', 'r', 0.3, 3.2],
  ['f_gestic_presentation_left_01', 'point', 'l', 2, 4],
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

if (import.meta.main) {
  const dir = process.argv[2], get = inputs(dir), takes = new Map<string, Sample[]>(), fps = 30
  const pieces = windows.map(([file, kind, side, a, b]) => {
    if (!takes.has(file)) takes.set(file, readArms(get(file), fps))
    const part = takes.get(file)!.slice(Math.round(a * fps), Math.round(b * fps) + 1)
    return reduce(file + '@' + a, kind, side, part, fps)
  })
  const data = { source: 'Microsoft Rocketbox', origin: 'Capture unconfirmed', license: 'LICENSE-Rocketbox.txt', pieces }
  writeFileSync('src/motion/real/data/rocketbox.json', JSON.stringify(data) + '\n')
}
