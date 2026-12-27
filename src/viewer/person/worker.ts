/** Builds body and head off the main thread and welds them, so the one on screen keeps walking meanwhile. */
import { buildBody } from '../../body/build.ts'
import { buildHair } from '../../hair/build.ts'
import { skinRoots } from '../../hair/skin.ts'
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
  const roots = skinRoots(head, data)
  joined.headVertex.forEach((to, from) => (paint.stubble[to] = roots[from]))
  postMessage({ person: data, joined, cloth: body.cloth, head, parts, paint, buildMs: performance.now() - start })
  // The hair comes after, so the person is not kept waiting for it.
  const before = performance.now()
  const hair = buildHair(data, head, joined)
  postMessage({ hairFor: data, hair: { ...hair, strands: undefined }, hairMs: performance.now() - before })
}
