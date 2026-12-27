/** Builds a person off the main thread, so the one on screen keeps walking meanwhile. */
import { buildBody } from '../../body/build.ts'
import { computeCorrectives, correctiveWeights } from '../../body/correctives.ts'
import { headStandin } from '../../body/headStandin.ts'
import { joinPerson } from '../../person/join.ts'
import { liveShapes, type Shape } from '../../body/live.ts'
import { neighbours } from '../../body/smooth.ts'
import type { Person } from '../../person/person.ts'

const names = Object.keys(correctiveWeights({}))
// the legs, elbows and back first, because walking needs them, then the raised arm in its three ways
const PARTS = [names.filter((n) => !n.startsWith('arm_')), ...['forward', 'side', 'turned'].map((way) => names.filter((n) => n.startsWith(`arm_${way}_`)))]
let next = 0

// the person goes to the screen first; the pose shapes follow, and a newer person interrupts them
self.onmessage = ({ data }: MessageEvent<Person>) => {
  clearTimeout(next)
  const start = performance.now()
  const body = buildBody(data)
  const joined = joinPerson(body, headStandin(body.measures))
  postMessage({ person: data, joined, cloth: body.cloth, buildMs: performance.now() - start })
  const quads = Array.from({ length: body.indices.length / 3 }, (_, t) => [...body.indices.subarray(t * 3, t * 3 + 3)])
  const near = neighbours(quads, body.positions.length / 3), shapes: Record<string, Shape> = {}
  const shape = (part: number) => {
    Object.assign(shapes, liveShapes(joined, computeCorrectives(body, body.measures, near, PARTS[part])))
    const last = part + 1 === PARTS.length
    postMessage({ person: data, shapes, shapesMs: last ? performance.now() - start : undefined })
    if (!last) next = self.setTimeout(() => shape(part + 1))
  }
  next = self.setTimeout(() => shape(0))
}
