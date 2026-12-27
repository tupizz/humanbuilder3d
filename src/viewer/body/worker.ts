/** Builds a person off the main thread, so the one on screen keeps walking meanwhile. */
import { buildBody } from '../../body/build.ts'
import { computeCorrectives } from '../../body/correctives.ts'
import { headStandin } from '../../body/headStandin.ts'
import { neighbours } from '../../body/smooth.ts'
import { joinPerson } from '../../person/join.ts'
import type { Person } from '../../person/person.ts'

/** the correctives a walk can reach */
const WALKING = ['hip_flexion_l', 'hip_flexion_r', 'knee_flexion_l', 'knee_flexion_r']

self.onmessage = ({ data }: MessageEvent<Person>) => {
  const start = performance.now()
  const body = buildBody(data)
  const triangles = Array.from({ length: body.indices.length / 3 }, (_, t) => [body.indices[t * 3], body.indices[t * 3 + 1], body.indices[t * 3 + 2]])
  const near = neighbours(triangles, body.positions.length / 3)
  body.morphs = computeCorrectives(body, body.measures, near, WALKING)
  const joined = joinPerson(body, headStandin(body.measures))
  postMessage({ person: data, joined, cloth: body.cloth, buildMs: performance.now() - start })
}
