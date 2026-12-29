/** The curves every page shares. Whoever serves them from somewhere else hands `curves` other addresses. */
import { curves, type Shared } from './moves.ts'
import { beside } from './where.ts'

let own: Shared | undefined
/** One copy for everybody on the page. Nothing is fetched before somebody needs it. */
export const shared = (): Shared => (own ??= curves(beside()))
