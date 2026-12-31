/** Gather the reference coordinates for waist.test.ts. Run tools/clothes/waist.ts
 * with SAVE_FRONT pointing to a directory on 4f90e5f2 and again on 1ea6d408.
 * Pass both directories in that order. Only the XYZ numbers go into the fixture. */
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { subjects } from './waist.ts'

const [live, lap] = process.argv.slice(2)
const pieces = []
for (const seed of subjects) for (const name of ['take', 'put', 'crouch', 'squat']) {
  const file = readFileSync(`${name === 'crouch' ? lap : live}/${seed}-${name}.f32`)
  const points = new Float32Array(file.buffer, file.byteOffset, file.length / 4)
  const bytes = Buffer.alloc(4 + 2 * points.length)
  bytes.writeUInt32LE(points.length)
  points.forEach((metres, i) => bytes.writeInt16LE(Math.round(metres * 10000), 4 + i * 2))
  pieces.push(bytes)
}
writeFileSync(new URL('../../src/clothes/front.i16.gz', import.meta.url), gzipSync(Buffer.concat(pieces)))
