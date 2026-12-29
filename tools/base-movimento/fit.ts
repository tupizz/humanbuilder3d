/** How high and how far ahead the hips have to be for thigh and knee to do what they did in the recordings. */
import { known, legAngles, stride, type Moment } from '../../src/motion/analyse.ts'
import { someone } from './body.ts'
import { FIT, Learned } from '../../src/motion/real/learned.ts'

/** Thigh and knee every tenth of a stride: 125 strides of adults under 50 (Van Criekinge), and the runs of four people (CMU). */
const REAL = {
  walk: { thigh: [22, 17, 6, -6, -16, -21, -13, 6, 18, 21], knee: [9, 18, 13, 5, 2, 10, 36, 56, 42, 11] },
  run: { thigh: [30, 25, 7, -15, -27, -17, 4, 29, 39, 33], knee: [31, 48, 43, 26, 24, 58, 90, 96, 74, 34] },
}
const s = someone({ sex: 1, age: 30, fat: 0.2, height: 1.78 })
export function bend(action: 'walk' | 'run') {
  const m = new Learned(s.rig, s.person, known.curves, []), moments: Moment[] = []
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
/** Least squares over the numbers of FIT, by differences: some steps of Gauss and Newton, each no longer than it helps. */
if (import.meta.main)
  for (const action of (process.argv[2]?.split(',') ?? ['walk', 'run']) as ('walk' | 'run')[]) {
    const by = FIT[action] as Record<string, number>, keys = Object.keys(by), n = keys.length, step = 0.008
    const miss = (b: ReturnType<typeof bend>) => [...b.thigh.map((v, i) => v - REAL[action].thigh[i]), ...b.knee.map((v, i) => v - REAL[action].knee[i])]
    let now = bend(action)
    for (let round = 0; round < 4; round++) {
      const from = { ...by }, r = miss(now)
      const J = keys.map((k) => {
        by[k] = from[k] + step
        const d = miss(bend(action)).map((v, i) => (v - r[i]) / step)
        by[k] = from[k]
        return d
      })
      // the normal equations, damped a little, solved by elimination
      const A = J.map((a, i) => [...J.map((b, j) => a.reduce((s, v, k) => s + v * b[k], 0) + (i === j ? 2e4 : 0)), -a.reduce((s, v, k) => s + v * r[k], 0)])
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) { const f = A[j][i] / A[i][i]; for (let k = i; k <= n; k++) A[j][k] -= f * A[i][k] }
      let better = false
      for (const share of [1, 0.4]) {
        keys.forEach((k, i) => (by[k] = from[k] + (share * A[i][n]) / A[i][i]))
        const b = bend(action)
        if (b.off < now.off - 0.02) { now = b; better = true; break }
      }
      if (!better) { Object.assign(by, from); break }
      console.log(action, round, now.off.toFixed(2), JSON.stringify(by))
    }
    console.log(' thigh', now.thigh.map(Math.round).join(' '), '\n  real', REAL[action].thigh.join(' '), '\n  knee', now.knee.map(Math.round).join(' '), '\n  real', REAL[action].knee.join(' '))
  }
