/** Where the curves of this package lie: apart, so that a page can ask for them before it has the code that reads them. */
import type { CurveFile } from './moves.ts'

// each address stands here whole, because that is what bundlers look for
export const beside = (): Record<CurveFile, string> => ({
  'gait.json': new URL('./real/data/gait.json', import.meta.url).href,
  'run.json': new URL('./real/data/run.json', import.meta.url).href,
  'steps.json': new URL('./real/data/steps.json', import.meta.url).href,
  'stairs.json': new URL('./real/data/stairs.json', import.meta.url).href,
  'wave.json': new URL('./real/data/wave.json', import.meta.url).href,
  'talk.json': new URL('./real/data/talk.json', import.meta.url).href,
  'point.json': new URL('./real/data/point.json', import.meta.url).href,
  'acts.json': new URL('./real/data/acts.json', import.meta.url).href,
})
/** the names of the files in src/motion/real/data */
export const CURVE_FILES = ['gait.json', 'run.json', 'steps.json', 'stairs.json', 'acts.json', 'wave.json', 'talk.json', 'point.json'] as const
