/** Builds a person, with the corrections for deep joint angles, off the main thread. */
import { buildBody } from '../../body/build.ts'
import { computeCorrectives } from '../../body/correctives.ts'
import { headStandin } from '../../body/headStandin.ts'
import { neighbours } from '../../body/smooth.ts'
import { joinPerson } from '../../person/join.ts'
import type { Person } from '../../person/person.ts'

self.onmessage = ({ data }: MessageEvent<Person>) => {
  const start = performance.now()
  const body = buildBody(data)
  const triangles = Array.from({ length: body.indices.length / 3 }, (_, t) => [...body.indices.subarray(t * 3, t * 3 + 3)])
  Object.assign(body.morphs, computeCorrectives(body, body.measures, neighbours(triangles, body.positions.length / 3)))
  postMessage({ person: data, joined: joinPerson(body, headStandin(body.measures)), cloth: body.cloth, buildMs: performance.now() - start })
}
