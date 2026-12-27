/** Builds body and head off the main thread and welds them, so the one on screen keeps walking meanwhile. */
import { buildBody } from '../../body/build.ts'
import { buildHeadScene } from '../../head/scene.ts'
import { joinPerson } from '../../person/join.ts'
import type { Person } from '../../person/person.ts'
import { paintPerson } from '../../skin/paint.ts'

// The body on screen: a new face, skin, hair or eyes goes on the same one.
let kept: { key: string; body: ReturnType<typeof buildBody> } | undefined

function bodyOf(person: Person) {
  const key = JSON.stringify({ ...person, face: 0, skin: 0, hair: 0, eyes: 0 })
  if (kept?.key !== key) kept = { key, body: buildBody(person) }
  return kept.body
}

self.onmessage = ({ data }: MessageEvent<Person>) => {
  const start = performance.now()
  const before = kept?.body
  const body = bodyOf(data)
  const { head, parts } = buildHeadScene(data)
  const joined = joinPerson(body, head)
  const paint = paintPerson(joined, head, data)
  const { morphs, ...arrays } = joined
  const moved = [...Object.values(arrays), ...Object.values(morphs), ...Object.values(paint)].map((a) => a.buffer as ArrayBuffer)
  postMessage({ person: data, joined, cloth: body.cloth, head, parts, paint, newBody: before !== body, buildMs: performance.now() - start }, { transfer: moved })
}
