/** Builds a person off the main thread, so the one on screen keeps walking meanwhile. */
import { buildBody } from '../../body/build.ts'
import { computeCorrectives } from '../../body/correctives.ts'
import { headStandin } from '../../body/headStandin.ts'
import { joinPerson } from '../../person/join.ts'
import { liveShapes } from '../../body/live.ts'
import { neighbours } from '../../body/smooth.ts'
import type { Person } from '../../person/person.ts'

// the person goes to the screen first; the pose shapes follow
self.onmessage = ({ data }: MessageEvent<Person>) => {
  const start = performance.now()
  const body = buildBody(data)
  const joined = joinPerson(body, headStandin(body.measures))
  postMessage({ person: data, joined, cloth: body.cloth, buildMs: performance.now() - start })
  const quads = Array.from({ length: body.indices.length / 3 }, (_, t) => [...body.indices.subarray(t * 3, t * 3 + 3)])
  const morphs = computeCorrectives(body, body.measures, neighbours(quads, body.positions.length / 3))
  postMessage({ person: data, shapes: liveShapes(joined, morphs), shapesMs: performance.now() - start })
}
