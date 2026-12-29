/** For whoever covers the page while it gets ready: the first person is made, compiled and seen; whoever may be asked for next is made while the page is used. */
import type { Person } from '../../person/person.ts'
import type { Progress } from '../../three/people.ts'
import { call } from '../person/bench.ts'
import { follow } from '../person/builder.ts'

/** `made` ends when somebody stands on the stage, `first` when they are seen there; the others are who the tabs may ask for next. */
interface Opening { made: Promise<void>; first: Promise<void>; others: Promise<Person[]> }
let begin!: (opening: Opening) => void
const begun = new Promise<Opening>((yes) => (begin = yes))
export { begin }

/** how much of the wait the files are, and how much is over when the person is made, by eye */
const FILES = 0.3, MADE = 0.9

/** Ends when the first person is seen. Call it once, as early as you like. */
export async function prepareAll(progress: (progress: Progress) => void): Promise<void> {
  follow((share) => progress({ part: 'files', share: share * FILES }))
  const { made, first, others } = await begun
  await made
  progress({ part: 'upload', share: MADE })
  await first
  progress({ part: 'upload', share: 1 })
  for (const person of await others) void call(person).catch(() => {})
}
