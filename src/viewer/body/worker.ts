/** Builds a person off the main thread, so the one on screen keeps walking meanwhile. */
import { buildBody } from '../../body/build.ts'
import { headStandin } from '../../body/headStandin.ts'
import { joinPerson } from '../../person/join.ts'
import type { Person } from '../../person/person.ts'

// walking stays below the angles at which the joint correctives start, so none are computed here
self.onmessage = ({ data }: MessageEvent<Person>) => {
  const start = performance.now()
  const body = buildBody(data)
  const joined = joinPerson(body, headStandin(body.measures))
  postMessage({ person: data, joined, cloth: body.cloth, buildMs: performance.now() - start })
}
