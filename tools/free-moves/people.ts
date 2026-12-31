/** Reduces the recordings of people to files the library loads. Reads the originals where they are and copies nothing of them.
 * node tools/free-moves/people.ts <folder with SHA256.txt> <where to write> <wave|talk|point ...>
 * The library uses `point.json` from here. The waves and the talk still come from reduce.ts, because they look better: see docs/movement.md. */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Take } from '../../src/motion/real/gesture.ts'
import { readGesture, type Action, type GestureFile } from '../../src/motion/real/gestureFile.ts'
import type { Side } from '../../src/motion/real/legs.ts'
import { readTrial, type Listed } from './bath.ts'
import { readBvh, type Recording } from './bvh.ts'
import { measure, summary } from './pointing.ts'
import { samples } from './recorded.ts'
import { reduce } from './reduce.ts'

/** Seconds in the recording. Each starts and ends with the arms hanging, except where somebody only listens.
 * The shrug at 3.1 s stays out: one wrist rises 24% of the arm and the other 18%, and the library only moves an arm from 20% on. */
export const windows: { file: string; name: string; kind: Take['kind']; side: Side; from: number; to: number }[] = [
  ...([['open right', 'r', 9, 11], ['open left', 'l', 11.2, 13.1], ['small left', 'l', 13.4, 15.1], ['small right', 'r', 19, 20.7]] as const)
    .map(([name, side, from, to]) => ({ file: '100style/Waving_ID.bvh', name, kind: 'wave' as const, side, from, to })),
  ...([
    ['tilt', 'listen', 'l', 0.6, 3.3], ['shake', 'listen', 'l', 7.1, 10.2], ['nods', 'listen', 'l', 10.2, 12.6], ['still', 'listen', 'l', 45.2, 48.4],
    ['finger', 'talk', 'r', 21, 24.2], ['moment', 'talk', 'r', 24.7, 28.1], ['palms', 'talk', 'r', 28.1, 32],
    ['wide', 'talk', 'l', 32.8, 36.6], ['away', 'talk', 'l', 36.9, 40.2], ['forget', 'talk', 'r', 40.7, 43.9],
  ] as const).map(([name, kind, side, from, to]) => ({ file: 'accad/Female1_D3_ConversationGestures.bvh', name, kind, side, from, to })),
]

/** Reads a file only when it is byte for byte the one listed. */
export function originals(dir: string) {
  const sums = new Map(readFileSync(join(dir, 'SHA256.txt'), 'utf8').trim().split('\n').map(line => [line.slice(66), line.slice(0, 64)]))
  return (name: string) => {
    const file = readFileSync(join(dir, name)), sum = createHash('sha256').update(file).digest('hex')
    if (sum !== sums.get(name)) throw new Error('Checksum mismatch for ' + name)
    return file.toString('utf8')
  }
}

export function cut(recording: Recording, { from, to }: { from: number; to: number }): Recording {
  const { fps, rows } = recording
  return { ...recording, rows: rows.slice(Math.round(from * fps), Math.round(to * fps) + 1) }
}

export function takes(read: (name: string) => string, kinds: Take['kind'][]): Take[] {
  const open = new Map<string, Recording>()
  return windows.filter(w => kinds.includes(w.kind)).map(w => {
    if (!open.has(w.file)) open.set(w.file, readBvh(read(w.file)))
    const part = cut(open.get(w.file)!, w)
    return reduce(w.name + '@' + w.from, w.kind, w.side, samples(part), part.fps)
  })
}

export function trials(read: (name: string) => string) {
  const index: Listed[] = JSON.parse(read('bath/index.json'))
  return index.map(listed => {
    const name = 'bath/' + listed.file
    return { person: listed.person, trial: readTrial(read(name), listed) }
  })
}

const make: Record<Action, (read: (name: string) => string) => GestureFile> = {
  wave: read => ({ source: '100STYLE by Ian Mason', license: 'LICENSE-100STYLE.txt', pieces: takes(read, ['wave']) }),
  talk: read => ({ source: 'Open Motion Project by ACCAD/The Ohio State University', license: 'LICENSE-ACCAD.txt', pieces: takes(read, ['talk', 'listen']) }),
  point: read => ({
    source: 'University of Bath, https://doi.org/10.15125/BATH-01594', license: 'LICENSE-Bath.txt', pieces: [],
    point: summary(trials(read).map(({ person, trial }) => ({ person, measures: measure(trial) }))),
  }),
}

if (import.meta.main) {
  const [, , dir, out, ...wanted] = process.argv
  if (!wanted.length || !wanted.every(w => w in make)) throw new Error('Say where the recordings are, where to write, and which of wave, talk and point')
  const read = originals(dir)
  mkdirSync(out, { recursive: true })
  for (const action of wanted as Action[]) {
    const file = readGesture(action, make[action](read)), text = JSON.stringify(file) + '\n'
    writeFileSync(join(out, action + '.json'), text)
    console.log(action, file.pieces.length, 'takes', text.length, 'bytes', createHash('sha256').update(text).digest('hex'))
  }
}
