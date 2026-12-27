/** How high and how far ahead the hips have to be for thigh and knee to do what they did in the recordings. */
import { legAngles, stride, type Moment } from '../../src/motion/analyse.ts'
import { CURVES, someone } from './body.ts'
import { FIT, Learned } from './learned.ts'

/** Thigh and knee every tenth of a stride: 125 strides of adults under 50 (Van Criekinge), and the runs of four people (CMU). */
const REAL = {
  walk: { thigh: [22, 17, 6, -6, -16, -21, -13, 6, 18, 21], knee: [9, 18, 13, 5, 2, 10, 36, 56, 42, 11] },
  run: { thigh: [30, 25, 7, -15, -27, -17, 4, 29, 39, 33], knee: [31, 48, 43, 26, 24, 58, 90, 96, 74, 34] },
}
const s = someone({ sex: 1, age: 30, fat: 0.2, height: 1.78 })
export function bend(action: 'walk' | 'run') {
  const m = new Learned(s.rig, s.person, CURVES, []), moments: Moment[] = []
  m.command({ action })
  for (let i = 0; i < 60 * 5.5; i++) {
    const frame = m.advance(1 / 60)
    moments.push({ frame, leg: { l: legAngles(frame, 'l'), r: legAngles(frame, 'r') } } as Moment)
  }
  const c = stride(moments), at = (v: number[]) => Array.from({ length: 10 }, (_, i) => v[i * 4])
  const thigh = at(c.thigh), knee = at(c.knee)
  const off = Math.sqrt([...thigh.map((v, i) => v - REAL[action].thigh[i]), ...knee.map((v, i) => v - REAL[action].knee[i])].reduce((a, v) => a + v * v, 0) / 20)
  return { off, thigh, knee }
}
if (import.meta.main)
  for (const action of (process.argv[2]?.split(',') ?? ['walk', 'run']) as ('walk' | 'run')[]) {
    let best = { off: 99, up: 0, ahead: 0 }
    for (const up of action === 'walk' ? [0, 0.008, 0.016] : [-0.02, 0]) for (const ahead of action === 'walk' ? [0.05, 0.07, 0.09] : [0.08, 0.1, 0.12]) {
      Object.assign(FIT[action], { up, ahead })
      const { off } = bend(action)
      if (off < best.off) best = { off, up, ahead }
    }
    Object.assign(FIT[action], best)
    const b = bend(action)
    console.log(action, best, '\n thigh', b.thigh.map(Math.round).join(' '), '\n  real', REAL[action].thigh.join(' '), '\n  knee', b.knee.map(Math.round).join(' '), '\n  real', REAL[action].knee.join(' '))
  }
