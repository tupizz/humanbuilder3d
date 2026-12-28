/** For whoever covers the page while it gets ready: everything that the tabs show at a touch is made, compiled and on the graphics card first. */
import type { Person } from '../../person/person.ts'
import type { Progress } from '../../three/people.ts'
import { call } from '../person/bench.ts'
import { follow } from '../person/builder.ts'

/** `made` ends when somebody stands on the stage, `first` when they are seen there; the others are who the tabs may ask for next. */
interface Opening { made: Promise<void>; first: Promise<void>; others: Person[] }
let begin!: (opening: Opening) => void
const begun = new Promise<Opening>((yes) => (begin = yes))
export { begin }

/** how much of the wait the files are, by eye */
const FILES = 0.3

/** Ends when nothing is left to do that would stop a picture. Call it once, as early as you like. */
export async function prepareAll(progress: (progress: Progress) => void): Promise<void> {
  let last = 0
  const tell = (part: Progress['part'], share: number) => progress({ part, share: (last = Math.max(last, share)) })
  follow((share) => tell('files', share * FILES))
  const { made, first, others } = await begun, done = [0, ...others.map(() => 0)]
  const one = (i: number) => (part: Progress['part'], share: number) => {
    done[i] = share
    tell(part, FILES + (1 - FILES) * done.reduce((sum, n) => sum + n, 0) / done.length)
  }
  void made.then(() => one(0)('upload', 0.5))
  await Promise.all([first.then(() => one(0)('upload', 1)), ...others.map((person, i) => call(person, false, one(i + 1)).then(() => one(i + 1)('upload', 1)))])
}
