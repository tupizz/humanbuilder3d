/** Grows the hair of a head that stands alone, off the main thread. */
import { buildBody } from '../../body/build.ts'
import { buildHair } from '../../hair/build.ts'
import { buildHeadScene } from '../../head/scene.ts'
import { joinPerson } from '../../person/join.ts'
import { forPage } from './post.ts'
import type { Person } from '../../person/person.ts'

self.onmessage = ({ data }: MessageEvent<Person>) => {
  const { head } = buildHeadScene(data)
  // The body is only what long hair rests on.
  const hair = buildHair(data, head, joinPerson(buildBody(data), head))
  postMessage({ person: data, hair: forPage(hair) })
}
