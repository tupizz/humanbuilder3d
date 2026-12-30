/**
 * Somebody takes a box up to one shoulder, walks with it there, stops and sets it down. Written before the movement was, from what could
 * go wrong: the wrong shoulder, or one side that works and the other not; a box that slides on the shoulder, goes through head, neck or
 * hand, or shakes; a hand ahead with its fingers in the air or its elbow up; a free hand that stays where it was; a trunk that leans under
 * the load, or further than somebody would, and a head that leans as far; weights that are not over the feet; 2 and 15 kg that look alike;
 * steps that change more than anybody measured; feet that slide; a box that is left up there, and a load nobody can stand upright under.
 */
import { describe, expect, test } from 'vitest'
import { legAngles } from '../analyse.ts'
import type { Thing } from './acting.ts'
import { FPS, SMALL, LARGE, make, film, gap, at, seen, palmOf, other, type Now } from './testing-shoulder.ts'

test('it goes on the right shoulder when nobody says which', () => {
  const { box, frame } = film('man', SMALL, 2).now.at(film('man', SMALL, 2).walk)!
  expect(seen(frame, box.at, at(frame, 'neck_01'))[0]).toBeLessThan(-0.1)
})

describe.each(['man', 'tall', 'small'])('%s, with 2, 8 and 15 kg in the same box', (name) => {
  const each = () => [2, 8, 15].map((mass) => film(name, SMALL, mass))
  const bend = ({ frame }: Now) => Math.max(legAngles(frame, 'l').knee, legAngles(frame, 'r').knee)
  test('the knees help the more, the heavier it is, and hardly at all with 2 kg', () => {
    const gives = each().map(({ now, up }) => {
      // from where it is at the belly: the straightest they are with it, and the deepest until it is over the shoulder
      const from = now.findIndex((n) => n.box.at[1] > 0.9), some = now.slice(from, up).map(bend), least = some.indexOf(Math.min(...some))
      return { most: Math.max(...some.slice(least)), more: Math.max(...some.slice(least)) - some[least] }
    })
    expect(gives[0].more).toBeLessThan(5)
    expect(gives[1].most).toBeGreaterThan(gives[0].most + 3)
    expect(gives[2].most).toBeGreaterThan(gives[1].most + 3)
    expect(gives[2].more).toBeGreaterThan(25)
  })
  test('the other hand is there 0.6 to 0.8 seconds after the word, and sets off and arrives softly', () => {
    for (const { rig, now, down, side } of each()) {
      const free = other(side), palm = (i: number) => palmOf(rig, now[i].frame, free), off = (i: number) => gap(now[i].box, palm(i)), least = Math.min(...Array.from({ length: 1.2 * FPS }, (_, k) => off(down + k)))
      let there = down
      while (off(there) > least + 0.01) there++
      expect((there - down) / FPS).toBeGreaterThan(0.55)
      expect((there - down) / FPS).toBeLessThan(0.87)
      const fast = Array.from({ length: there - down }, (_, k) => Math.hypot(...palm(down + k + 1).map((v, c) => v - palm(down + k)[c])) * FPS), top = Math.max(...fast)
      // a metre and more round the elbow in half a second
      expect(top).toBeLessThan(4.3)
      expect(Math.max(...fast.slice(0, 6), ...fast.slice(-3))).toBeLessThan(0.5 * top)
    }
  })
  test('on the way back it leaves the shoulder a quarter of a second after the other hand is on it', () => {
    for (const { rig, now, down, side } of each()) {
      const free = other(side), off = (n: Now) => gap(n.box, palmOf(rig, n.frame, free))
      // it goes when it is 3 mm over the lowest it was since, and the hand is there when it is as near as it is then
      let low = 9; const goes = now.findIndex((n, i) => i > down && ((low = Math.min(low, n.box.at[1])), n.box.at[1] > low + 0.003)), on = now.findIndex((n, i) => i > down && off(n) < off(now[goes]) + 0.003)
      expect((goes - on) / FPS).toBeGreaterThan(0.1)
      expect((goes - on) / FPS).toBeLessThan(0.35)
      // and it does not stop again: every fifth of a second it is 1 cm further, or a tenth of a quarter turn
      const under = now.findIndex((n, i) => i > goes && n.on < 1.3)
      for (let i = goes + 6; i < under - 12; i += 6) {
        const [a, b] = [now[i].box, now[i + 12].box]
        expect(Math.hypot(...a.at.map((v, k) => v - b.at[k])) / 0.01 + Math.abs(a.yaw - b.yaw) / 0.157).toBeGreaterThan(1)
      }
    }
  })
})

test('a weight that would pull somebody over is not taken up to the shoulder, and the answer says how much would do', () => {
  const { m } = make('man')
  m.advance(1 / FPS)
  m.lifts = { mass: 200, share: 3 }
  const box = (mass: number): Thing => ({ size: LARGE, mass, at: [0, 0, 0], yaw: 0, roll: 0 }), wish = m.asks('lift', box(120), 'l')
  m.advance(2)
  expect(wish.state).toBe('refused')
  const most = Number(/too heavy for one shoulder: up to (\d+) kg/.exec(wish.error!.message)?.[1])
  expect(most).toBeGreaterThan(23)
  expect(most).toBeLessThan(120)
  expect(() => m.prepare('lift', box(most), 'l')).not.toThrow()
})

test('who has it up there walks on when told to while it goes up, and neither runs nor takes the stairs with it', () => {
  const { m } = make('man'), box: Thing = { size: SMALL, mass: 4, at: [0, 0, 0], yaw: 0, roll: 0 }
  m.advance(1 / FPS)
  m.prepare('lift', box, 'l')
  m.act()
  m.advance(4)
  m.command({ action: 'walk' })
  m.advance(8)
  expect(m.current.speed).toBeGreaterThan(0.6)
  expect(box.at[1]).toBeGreaterThan(1.4)
  expect(() => m.command({ action: 'run' })).toThrow(/hands full|on the shoulder/)
})
