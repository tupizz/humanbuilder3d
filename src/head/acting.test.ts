// How one expression goes over into another: seen at sixty pictures a second, as a visitor would.
import { describe, expect, it } from 'vitest'
import { createActing } from './acting.ts'
import type { MoodName } from './moods.ts'

const FRAME = 1 / 60
/** Every picture of a play: at which second which expression is asked for, how strong, and whether anybody is near. */
function film(seconds: number, cues: [at: number, mood: MoodName | null, force?: number][], seed = 7, near: (t: number) => boolean = () => true) {
  const acting = createActing(seed), left = [...cues]
  return Array.from({ length: Math.round(seconds / FRAME) }, (_, i) => {
    const t = i * FRAME
    while (left.length && left[0][0] <= t) { const [, mood, force] = left.shift()!; acting.feel(mood, force) }
    const { moves, lids, head } = acting.advance(FRAME, near(t))
    return { t, moves: { ...moves }, lids, head: { ...head } }
  })
}
type Frame = ReturnType<typeof film>[number]
const row = (frames: Frame[], move: string) => frames.map((f) => f.moves[move] ?? 0)
/** When a move has gone this share of its way for the first time. */
const when = (frames: Frame[], move: string, share: number) => { const all = row(frames, move), to = Math.max(...all); return frames[all.findIndex((v) => v >= share * to)].t }

describe('a smile that begins', () => {
  const frames = film(3, [[0.2, 'grin']])
  // 0.60 s on the average, with a deviation of 0.25 (Schmidt, Bhattacharya and Denlinger 2009, table 1)
  it('takes as long as that of real people', () => {
    const took = when(frames, 'lip_corner_puller_l', 0.97) - when(frames, 'lip_corner_puller_l', 0.03)
    expect(took).toBeGreaterThan(0.4)
    expect(took).toBeLessThan(0.85)
  })
  it('the eye moves before the mouth, and the jaw comes last', () => {
    const start = (move: string) => when(frames, move, 0.1)
    expect(start('lip_corner_puller_l') - start('outer_brow_raiser_l')).toBeGreaterThan(0.05)
    expect(start('jaw_drop') - Math.min(start('lip_corner_puller_l'), start('lip_corner_puller_r'))).toBeGreaterThan(0.03)
  })
  it('both sides do not arrive together', () => {
    for (const move of ['lip_corner_puller', 'cheek_raiser', 'outer_brow_raiser']) expect(Math.abs(when(frames, `${move}_l`, 0.9) - when(frames, `${move}_r`, 0.9)), move).toBeGreaterThan(0.03)
  })
  it('it sets off and arrives softly', () => {
    const all = row(frames, 'lip_corner_puller_l'), speed = all.slice(1).map((v, i) => v - all[i]), most = Math.max(...speed), top = speed.indexOf(most), first = speed.findIndex((v) => v > 0)
    expect(speed[first]).toBeLessThan(0.1 * most)
    expect(top - first).toBeGreaterThan(8)
  })
})

describe('any play', () => {
  const plays = [film(12, [[0, 'calm'], [1, 'smile'], [2.6, 'laugh'], [4.4, 'doubt'], [6, 'attention'], [7.5, 'worry'], [9, 'tired'], [10.6, 'grin', 0.5]]), film(4, [[0, 'laugh'], [0.3, 'worry'], [0.55, 'grin'], [0.8, null], [1.1, 'attention']])]
  // the fastest real onset is a third of a second long, and at its fastest a soft move goes a tenth of its way in one picture then
  it('no picture jumps, also when somebody changes their mind half-way', () => {
    for (const frames of plays) for (let i = 1; i < frames.length; i++) for (const move of new Set([...Object.keys(frames[i].moves), ...Object.keys(frames[i - 1].moves)])) expect(Math.abs((frames[i].moves[move] ?? 0) - (frames[i - 1].moves[move] ?? 0)), `${move} at ${frames[i].t.toFixed(2)}`).toBeLessThan(0.1)
  })
  it('nor does its speed', () => {
    for (const frames of plays) for (let i = 2; i < frames.length; i++) for (const move of Object.keys(frames[i].moves)) expect(Math.abs((frames[i].moves[move] ?? 0) - 2 * (frames[i - 1].moves[move] ?? 0) + (frames[i - 2].moves[move] ?? 0)), `${move} at ${frames[i].t.toFixed(2)}`).toBeLessThan(0.02)
  })
  it('no muscle pushes the wrong way', () => {
    for (const frames of plays) for (const { moves } of frames) for (const [move, v] of Object.entries(moves)) expect(v, move).toBeGreaterThan(-0.03)
  })
})

it('a face that is held is never still, and never restless', () => {
  const held = film(9, [[0, 'grin']]).filter(({ t }) => t > 2), all = row(held, 'lip_corner_puller_l'), mean = all.reduce((a, b) => a + b, 0) / all.length
  for (let s = 0; s + 90 <= all.length; s += 90) expect(Math.max(...all.slice(s, s + 90)) - Math.min(...all.slice(s, s + 90))).toBeGreaterThan(0.004 * mean)
  expect(Math.max(...all) - Math.min(...all)).toBeLessThan(0.2 * mean)
  expect(mean).toBeGreaterThan(0.6)
})
it('who is far away lets go of it, and takes it up again', () => {
  const frames = film(5, [[0, 'laugh']], 7, (t) => t < 2 || t > 3.5), at = (t: number) => Object.values(frames[Math.round(t / FRAME)].moves).reduce((a, b) => a + Math.abs(b), 0)
  expect(at(1.9)).toBeGreaterThan(2)
  expect(at(3)).toBe(0)
  expect(at(4.8)).toBeGreaterThan(2)
  for (let i = 1; i < frames.length; i++) expect(Math.abs((frames[i].moves.jaw_drop ?? 0) - (frames[i - 1].moves.jaw_drop ?? 0))).toBeLessThan(0.06)
})
it('without an expression there is nothing to add up', () => {
  const frames = film(4, [[0, 'laugh'], [1.5, null]])
  expect(frames[frames.length - 1].moves).toEqual({})
  expect(film(1, [])[30].moves).toEqual({})
})
it('one seed plays it alike every time, another one a little differently', () => {
  const play: [number, MoodName][] = [[0, 'smile']]
  expect(film(2, play, 3)).toEqual(film(2, play, 3))
  expect(film(2, play, 4)).not.toEqual(film(2, play, 3))
})
