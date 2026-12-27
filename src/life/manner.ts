/** What stays the same in one person: how they turn round, how stiff the neck is and how the hands hang. */
import type { Hand, TurnWay } from '../motion/ask.ts'
import type { Measures } from '../person/measure.ts'
import { clamp, type Person } from '../person/person.ts'
import { createChance, deg } from './chance.ts'

export interface Manner {
  turn: TurnWay
  /** how far the head goes ahead of the chest on the way round, radians */
  neck: number
  /** the left and the right hand as they hang */
  hands: [Hand, Hand]
}

/** Our own choices, looked at and not measured. */
const HANDS: Hand[] = [
  { curl: 0.12, wrist: 0, deviation: 0, turn: -6 * deg },
  { curl: 0.22, wrist: 10 * deg, deviation: 5 * deg, turn: 8 * deg },
  { curl: 0.31, wrist: -4 * deg, deviation: -5 * deg, turn: 0 },
  { curl: 0.4, wrist: 5 * deg, deviation: 0, turn: 14 * deg },
  { curl: 0.5, wrist: 2 * deg, deviation: -8 * deg, turn: -4 * deg },
]

/**
 * Turning half round takes 2.95 to 4.31 steps and 1.7 to 3.1 s at 20 to 40 years and 3.4 to 4.8 steps and 2.2 to
 * 3.2 s past 65, from fast to slow, with the head 17 to 22 and 9 to 19 degrees ahead of the chest (PMC8074235).
 * There somebody turned on a signal. For a ball behind them the head goes further ahead: held to those numbers it
 * looked carried round by the body.
 */
export function mannerOf(person: Person, measures: Measures, id: string, attention: number, beside: TurnWay[] = []): Manner {
  const draw = createChance(person.seed, `${id}/manner`)
  const older = clamp((person.age - 50) / 25, 0, 1), heavy = clamp((measures.bmi - 25) / 15, 0, 1), eager = attention - 0.65
  const hands = [...HANDS]
  hands.splice(Math.floor(draw.next() * 5), 1)
  hands.splice(Math.floor(draw.next() * 4), 1)
  const own = (h: Hand): Hand => ({ curl: h.curl + draw.range(-0.03, 0.03), wrist: h.wrist + draw.range(-3, 3) * deg, deviation: h.deviation + draw.range(-2, 2) * deg, turn: h.turn + draw.range(-4, 4) * deg })
  const way = (): TurnWay => ({
    wide: clamp(1.01 - 0.15 * older - 0.12 * heavy + 0.35 * eager + draw.range(-0.14, 0.14), 0.7, 1.06),
    pace: clamp(1.28 + 0.22 * older + 0.12 * heavy - 0.7 * eager + draw.range(-0.28, 0.28), 0.95, 1.6),
    arms: clamp(1.1 - 0.4 * older + 0.8 * eager + draw.range(-0.5, 0.6), 0.3, 1.8),
    first: draw.chance(0.35) ? 'far' : 'near',
  })
  // drawn alone, one pair in six turned alike: of a few ways that suit this person, the one least like those beside them
  const apart = (a: TurnWay) => Math.min(...beside.map((b) => Math.abs(a.wide - b.wide) / 0.14 + Math.abs(a.pace - b.pace) / 0.28 + Math.abs(a.arms - b.arms) / 0.55))
  const ways = Array.from({ length: beside.length ? 6 : 1 }, way)
  return {
    turn: ways.reduce((a, b) => (apart(b) > apart(a) ? b : a)),
    neck: clamp(58 - 20 * older + 20 * eager + draw.range(-5, 5), 34, 65) * deg,
    hands: [own(hands[0]), own(hands[1])],
  }
}
