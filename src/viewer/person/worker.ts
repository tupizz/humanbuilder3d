/** Builds body and head off the main thread and welds them, so the one on screen keeps walking meanwhile. */
import { buildBody } from '../../body/build.ts'
import { buildHeadScene } from '../../head/scene.ts'
import { joinPerson } from '../../person/join.ts'
import type { Person } from '../../person/person.ts'
import { paintPerson } from '../../skin/paint.ts'

self.onmessage = ({ data }: MessageEvent<Person>) => {
  const start = performance.now()
  const body = buildBody(data)
  const { head, parts } = buildHeadScene(data)
  const joined = joinPerson(body, head)
  const paint = paintPerson(joined, head, data)
  postMessage({ person: data, joined, cloth: body.cloth, head, parts, paint, buildMs: performance.now() - start })
}
