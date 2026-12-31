/** For whoever covers the page while it gets ready: the first person is made, compiled and seen; whoever may be asked for next is made while the page is used. */
import type { Person } from '../../person/person.ts'
import type { Progress } from '../../three/people.ts'
import { expects } from '../person/bench.ts'
import { follow } from '../person/builder.ts'

/** `made` ends when somebody stands on the stage, `first` when they are seen there; the others are who the tabs may ask for next. */
interface Opening { made: Promise<void>; first: Promise<void>; others: Promise<Person[]> }
let begin!: (opening: Opening) => void
const begun = new Promise<Opening>((yes) => (begin = yes))
/** Says that the page cannot open, and why. */
let fail!: (why: Error) => void
const failed = new Promise<never>((_, no) => (fail = no))
failed.catch(() => {})
export { begin, fail }

/** how much of the wait the files are, and how much is over when the person is made, by eye */
const FILES = 0.3, MADE = 0.9

let covered = false
/** Whether something still lies over the page. The first person stands still behind it, in the pose of the picture that is seen there. */
export const waits = () => covered
/** Says that nothing lies over the page any more, and the person may move. */
export const uncovered = () => void (covered = false)

/** Ends when the first person is seen, or in an error as soon as it is known that nobody will come. Call it once, as early as you like. */
export const prepareAll = (progress: (progress: Progress) => void): Promise<void> => Promise.race([failed, prepared(progress)])
async function prepared(progress: (progress: Progress) => void): Promise<void> {
  covered = true
  follow((share) => progress({ part: 'files', share: share * FILES }), fail)
  const { made, first, others } = await begun
  await made
  progress({ part: 'upload', share: MADE })
  await first
  progress({ part: 'upload', share: 1 })
  for (const person of await others) void expects(person).catch(() => {})
}
