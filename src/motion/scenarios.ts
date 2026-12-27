/** The people and the chains of commands that the tests, the films and the report are made with. */
import type { PersonPatch } from '../person/person.ts'
import type { Script } from './analyse.ts'
import type { Stretch } from './rules.ts'

export const PEOPLE = {
  average: { sex: 1, age: 30, fat: 0.2, height: 1.75 },
  small: { sex: 0, age: 25, fat: 0.16, height: 1.5 },
  tall: { sex: 1, age: 35, fat: 0.14, height: 1.95 },
  heavy: { sex: 1, age: 45, fat: 0.42, height: 1.72 },
  old: { sex: 0, age: 75, fat: 0.33, height: 1.6 },
  lean: { sex: 1, age: 24, fat: 0.08, height: 1.72 },
  young: { sex: 0, age: 18, fat: 0.25, height: 1.65 },
} satisfies Record<string, PersonPatch>

export interface Scenario { script: Script[]; seconds: number }

const scenario = (seconds: number, ...script: [at: number, command: Script['command']][]): Scenario => ({ seconds, script: script.map(([at, command]) => ({ at, command })) })

export const SCENARIOS = {
  walk: scenario(8, [0.5, { action: 'walk' }], [5.5, { action: 'stop' }]),
  run: scenario(10, [0.3, { action: 'run' }], [7, { action: 'stop' }]),
  crouch: scenario(6, [0.5, { action: 'crouch', depth: 1 }], [3.5, { action: 'stop' }]),
  stairsUp: scenario(9, [0.3, { action: 'stairs', direction: 'up', riser: 0.17, count: 6 }]),
  stairsDown: scenario(9, [0.3, { action: 'stairs', direction: 'down', riser: 0.17, count: 6 }]),
  turns: scenario(13, [0.3, { action: 'walk' }], [3, { action: 'turn', heading: Math.PI / 2 }], [6, { action: 'stop' }], [8.5, { action: 'turn', heading: -Math.PI / 2 }], [11, { action: 'stop' }]),
  chain: scenario(19, [0.3, { action: 'walk', speed: 0.8 }], [3, { action: 'run' }], [7, { action: 'walk' }], [10, { action: 'stop' }], [12, { action: 'crouch', depth: 1 }], [14, { action: 'walk', speed: 1 }], [17, { action: 'stop' }]),
  kerb: scenario(13, [0.3, { action: 'stairs', direction: 'up', riser: 0.14, count: 1 }], [6, { action: 'stairs', direction: 'down', riser: 0.14, count: 1 }], [11, { action: 'stop' }]),
} satisfies Record<string, Scenario>

export type PersonName = keyof typeof PEOPLE
export type ScenarioName = keyof typeof SCENARIOS

/** Five bodies the rules of movement are judged on. */
export const FIVE = {
  man: { sex: 1, age: 30, fat: 0.2, height: 1.78 },
  small: { sex: 0, age: 25, fat: 0.2, height: 1.5 },
  tall: { sex: 1, age: 35, fat: 0.14, height: 2 },
  heavy: { sex: 1, age: 45, fat: 0.45, height: 1.72 },
  old: { sex: 0, age: 75, fat: 0.33, height: 1.6 },
} satisfies Record<string, PersonPatch>

/** Every movement and every change from one to another, each judged on its own stretch of a scene. */
export const SCENES: { script: Script[]; stretches: Record<string, Pick<Stretch, 'from' | 'to' | 'like' | 'turning' | 'still'>> }[] = [
  {
    ...scenario(0, [2, { action: 'walk' }], [6.5, { action: 'stop' }]),
    stretches: { stand: { from: 1, to: 2 }, 'stand to walk': { from: 1.8, to: 3.5, like: 'walk', still: { start: true } }, walk: { from: 3.5, to: 6.5, like: 'walk' }, 'walk to stand': { from: 6.5, to: 10.5, like: 'walk', still: { end: true } } },
  },
  {
    ...scenario(0, [2, { action: 'run' }], [6.5, { action: 'stop' }]),
    stretches: { 'stand to run': { from: 1.8, to: 4, like: 'run', still: { start: true } }, run: { from: 4, to: 6.5, like: 'run' }, 'run to stand': { from: 6.5, to: 11.5, like: 'run', still: { end: true } } },
  },
  {
    ...scenario(0, [0.3, { action: 'walk' }], [3, { action: 'run' }], [7, { action: 'walk' }]),
    stretches: { 'walk to run': { from: 3, to: 5, like: 'run' }, 'run to walk': { from: 7, to: 9.5, like: 'run' } },
  },
  {
    ...scenario(0, [0.3, { action: 'walk' }], [3, { action: 'turn', heading: Math.PI / 2 }], [6, { action: 'stop' }], [9, { action: 'turn', heading: -Math.PI / 2 }]),
    stretches: { 'walk, turning': { from: 3, to: 6, like: 'walk', turning: true }, 'stand, turning': { from: 8.9, to: 12.5, turning: true, still: { start: true } } },
  },
  {
    ...scenario(0, [0.3, { action: 'run' }], [4, { action: 'turn', heading: Math.PI / 2 }]),
    stretches: { 'run, turning': { from: 4, to: 7, like: 'run', turning: true } },
  },
  {
    ...scenario(0, [2, { action: 'crouch', depth: 1 }], [5, { action: 'stop' }]),
    stretches: { 'crouch and up': { from: 1.8, to: 9, still: { start: true, end: true } } },
  },
  {
    ...scenario(0, [0.3, { action: 'stairs', direction: 'up', riser: 0.17, count: 6 }], [9, { action: 'stairs', direction: 'down', riser: 0.17, count: 6 }]),
    stretches: { 'stairs up': { from: 0.3, to: 8.8 }, 'stairs down': { from: 9, to: 17 } },
  },
]
