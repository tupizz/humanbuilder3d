/** Where the curves of this package lie, and the ones every page shares. Whoever serves them from somewhere else hands `curves` other addresses. */
import { curves, type CurveFile, type Shared } from './moves.ts'

// each address stands here whole, because that is what bundlers look for
export const beside = (): Record<CurveFile, string> => ({
  'gait.json': new URL('./real/data/gait.json', import.meta.url).href,
  'run.json': new URL('./real/data/run.json', import.meta.url).href,
  'steps.json': new URL('./real/data/steps.json', import.meta.url).href,
  'stairs.json': new URL('./real/data/stairs.json', import.meta.url).href,
  'acts.json': new URL('./real/data/acts.json', import.meta.url).href,
})
let own: Shared | undefined
/** One copy for everybody on the page. Nothing is fetched before somebody needs it. */
export const shared = (): Shared => (own ??= curves(beside()))
