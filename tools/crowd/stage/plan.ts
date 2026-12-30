/** Who stands where and does what, for the pages and for the film made without a browser. */
import type { Box, CrowdData, CrowdLists, JoinOptions, Someone } from '../../../src/crowd/lists.ts'
import { clipsOf, type Part, type Spot } from '../../../src/crowd/play.ts'

/** Where the camera stands, what it looks at, and the degrees that it sees from top to bottom. */
export interface View { at: [number, number, number]; to: [number, number, number]; fov: number }
/** `pairs` are places in `actors`: those two share one box. */
export interface Scene { view: View; actors: JoinOptions[]; pairs: [number, number][] }
/** A box belongs to nobody: it is where the last one who had it left it. */
export const boxOf = (one: Someone, two: Someone): Box => { const a = one.box!, b = two.box!; return b.since > a.since ? b : a }
/** Plays the actors by the second of the scene: `step` moves the crowd on, and for a second that is over everybody begins again. */
export function played(crowd: Pick<CrowdLists, 'add' | 'remove'>, actors: JoinOptions[], step: (seconds: number) => void) {
  const people: Someone[] = []
  let now = Infinity
  return {
    people,
    to(seconds: number) {
      if (seconds < now) {
        for (const one of people.splice(0)) crowd.remove(one)
        for (const one of actors) people.push(crowd.add(one))
        now = 0
      }
      step(seconds - now)
      now = seconds
    },
  }
}
/** What `add` of a crowd takes: `since` is how much of it is over at second 0. */
const joins = (person: number, parts: Part[], { x, z, yaw }: Spot, since: number): JoinOptions => ({ person, at: [x, 0, z], facing: yaw, moves: parts.map(({ clip, turns }) => ({ clip: clip.name, turns })), since })
/** Meters of a lane that belong to one person, and how many of them they may walk. */
const LANE = 12, WALK = 8.5

/** Two and two who face each other across one box; their arms are long enough together to stay clear of the other one. */
const PAIRS = [[0, 1], [10, 3]]
/** One of each pair lifts the box and puts it down, and then the other one lifts the same box. */
export function acts({ file }: CrowdData, count: number, from = 0): Scene {
  const actors = Array.from({ length: Math.ceil(count / 2) }, (_, pair) => {
    const own = PAIRS[pair % 2].map((i) => (from + i + (pair >> 1) * 4) % file.people.length), clips = own.map((person) => clipsOf(file, person)), middle = [pair % 2 ? 0.8 : -0.42, 0.9 - pair * 2.1], yaw = pair % 2 ? 1 : 1.25
    const lists: Part[][] = [[], []], add = (who: number, ...names: string[]) => { for (const name of names) lists[who].push({ clip: clips[who].get(name)!, turns: 1 }) }, sum = (who: number) => lists[who].reduce((s, p) => s + p.clip.seconds, 0)
    // whoever has nothing to do stands until the other one is ready
    const turn = (who: number, ...names: string[]) => { while (sum(who) < sum(1 - who)) add(who, 'stand'); add(who, ...names) }
    const low = ['crouch-down', 'crouch', 'crouch-up'], box = ['lift', 'put-down']
    if (pair % 2) { add(0, 'stand'); turn(1, ...low) }
    turn(0, ...box)
    turn(1, ...box)
    if (pair % 2 === 0) turn(0, ...low)
    for (const who of [0, 1]) for (let i = 0; i < 6; i++) add(who, 'stand')
    return own.map((person, who) => {
      const way = yaw + who * Math.PI, [, , ahead] = clips[who].get('lift')!.box!.places[0]
      return joins(person, lists[who], { x: middle[0] - ahead * Math.sin(way), z: middle[1] - ahead * Math.cos(way), yaw: way }, 0)
    })
  }).flat()
  return { view: { at: [0, 2.1, 9.4], to: [0, 0.78, 0], fov: 25 }, actors, pairs: Array.from({ length: actors.length / 2 }, (_, pair) => [pair * 2, pair * 2 + 1]) }
}

/** People in lanes from near to far, seen by the camera of the game: 40 degrees, on a phone held upright. Each stands, sets off, walks and stops at a time of their own for `seconds`. */
export function street({ file }: CrowdData, count: number, aspect: number, seconds = 24): Scene {
  let state = 7
  const chance = () => { state = (state * 1103515245 + 12345) % 2147483648; return state / 2147483648 }, actors: JoinOptions[] = []
  for (let z = 22; actors.length < count; z += LANE) {
    const half = Math.floor((Math.min(40, 2 * z * Math.tan((20 * Math.PI) / 180) * aspect * 0.94) / 1.1 - 1) / 2)
    for (let lane = -half; lane <= half && actors.length < count; lane++) {
      const person = actors.length % file.people.length, clips = clipsOf(file, person), one = (name: string, turns = 1): Part => ({ clip: clips.get(name)!, turns }), list: Part[] = []
      const sum = (of: 'seconds' | 'metres') => list.reduce((s, p) => s + p.clip[of] * p.turns, 0)
      if (chance() < 0.4) list.push(one('walk', 2), one('stop'))
      while (sum('seconds') < seconds + 5) {
        // the package of a street has no leaning on the other leg
        list.push(...(chance() < 0.35 && clips.has('to-other') ? [one('to-other'), one('stand-other'), one('from-other')] : [one('stand')]))
        if (sum('metres') > WALK - 3) continue
        const gait = chance()
        list.push(one(chance() < 0.5 ? 'start-left' : 'start-right'), one('walk', 1), ...(gait < 0.3 ? [one('walk-fast', 1)] : gait < 0.55 ? [one('walk-slow', 1)] : [one('walk', 1)]), one('stop'))
      }
      // in one lane everybody goes the same way, and the nearest ones go away from the camera
      const away = z < 23 || lane % 2 === 0, since = chance() * 5
      actors.push(joins(person, list, { x: lane * 1.1 + (chance() - 0.5) * 0.25, z: -z + (away ? 2 : -2), yaw: away ? Math.PI : 0 }, since))
    }
  }
  return { view: { at: [0, 9, 0], to: [0, -5.5, -60], fov: 40 }, actors, pairs: [] }
}

/** Meters between two people beside each other and between two lines, the height that the camera looks at and how far down it looks. */
const APART = 1, LINES = 2, CHEST = 0.86, DOWN = 0.16
/** Everybody in one or two lines before the camera, `tall` pixels to 1.70 m in the middle: at second 0 each is in their place and in the middle of something else, first steps, walks, stops and standing. */
export function lines({ file, player }: CrowdData, count: number, height: number, tall: number, from = 0): Scene {
  const deep = count > 8 ? 2 : 1, wide = Math.ceil(count / deep), far = (1.7 * height) / (2 * Math.tan((20 * Math.PI) / 180) * tall), actors = Array.from({ length: count }, (_, i) => {
    const person = (from + i) % file.people.length, clips = clipsOf(file, person), row = Math.floor(i / wide), x = (i % wide) - (wide - 1) / 2 + (deep > 1 ? row / 2 - 0.25 : 0), z = (deep - 1) / 2 - row, yaw = [0.3, -0.7, Math.PI - 0.4, 1.2, 0, -1.9, 0.8][i % 7]
    const parts = [[i % 2 ? 'start-left' : 'start-right', 1], ['walk', 1], [i % 3 ? 'walk-slow' : 'walk-fast', 2], ['walk', 1], ['stop', 1], ['stand', 1]].map(([n, turns]): Part => ({ clip: clips.get(n as string)!, turns: turns as number }))
    // where they are by then without a spot of their own is how far they have to begin from their place
    const first = player(person, parts, { x: 0, z: 0, yaw }), since = first.seconds * ((0.12 + i * 0.618034) % 1), { way } = first.at(since)
    return joins(person, parts, { x: x * APART - way * Math.sin(yaw), z: z * LINES - way * Math.cos(yaw), yaw }, since)
  })
  return { view: { at: [0, CHEST + far * Math.sin(DOWN), far * Math.cos(DOWN)], to: [0, CHEST, 0], fov: 40 }, actors, pairs: [] }
}
