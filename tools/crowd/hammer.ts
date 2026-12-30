/** The worked example of docs/crowd.md: gives everybody in a folder a clip of hammering, `node tools/crowd/hammer.ts <folder>`. */
import { appendFileSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { turned } from '../../src/crowd/clip.ts'
import { readFrame, writeFrames, type CrowdFile, type Frame } from '../../src/crowd/format.ts'

const folder = process.argv[2], file: CrowdFile = JSON.parse(readFileSync(join(folder, 'crowd.json'), 'utf8')), moves = readFileSync(join(folder, 'moves.bin'))
const bone = (name: string) => file.bones.indexOf(name), FRAMES = 24, SECONDS = 0.8
let at = statSync(join(folder, 'moves.bin')).size
for (const person of file.people) {
  if (person.moves.some((m) => m.name === 'hammer')) throw new Error('these people can hammer already')
  const stand = person.moves.find((m) => m.name === 'stand') ?? person.moves[0], still = readFrame(file, moves.buffer.slice(moves.byteOffset, moves.byteOffset + moves.length) as ArrayBuffer, stand, 0), list: Frame[] = []
  for (let i = 0; i < FRAMES; i++) {
    // up slowly and down fast, and at both ends of the clip the arm is up
    const u = i / FRAMES, down = u < 0.35 ? (1 - Math.cos((Math.PI * u) / 0.35)) / 2 : (1 + Math.cos((Math.PI * (u - 0.35)) / 0.65)) / 2
    // to raise an arm ahead is to turn it around the axis that points to the right of the person: -x
    let f = turned(still, file.parents, bone('upperarm_r'), [-1, 0, 0], 1.5 - 0.7 * down)
    f = turned(f, file.parents, bone('lowerarm_r'), [-1, 0, 0], 1.3 - 1.0 * down)
    list.push(f)
  }
  const bytes = writeFrames(list)
  person.moves.push({ name: 'hammer', at, frames: FRAMES, seconds: SECONDS, loops: true, metres: 0, left: [[0, SECONDS]], right: [[0, SECONDS]] })
  appendFileSync(join(folder, 'moves.bin'), bytes)
  at += bytes.length
}
writeFileSync(join(folder, 'crowd.json'), JSON.stringify(file))
