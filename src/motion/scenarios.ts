/** The people and the chains of commands that the tests, the films and the report are made with. */
import type { PersonPatch } from '../person/person.ts'
import type { Script } from './analyse.ts'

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
