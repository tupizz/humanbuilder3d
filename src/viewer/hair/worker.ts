/** Grows the hair of a head that stands alone, off the main thread. */
import { buildBody } from '../../body/build.ts'
import { buildHair } from '../../hair/build.ts'
import { placesOf } from '../../hair/places.ts'
import { withBody } from '../../hair/under.ts'
import type { Head } from '../../head/head.ts'
import type { Person } from '../../person/person.ts'
import { forPage } from './post.ts'

self.onmessage = ({ data: { person, head } }: MessageEvent<{ person: Person; head: Head }>) => {
  // The body is only what long hair rests on.
  postMessage({ person, hair: forPage(buildHair(person, head, withBody(person, placesOf(head), buildBody(person)))) })
}
