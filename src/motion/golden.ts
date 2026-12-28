/** One hash for each scenario over the bytes of every rotation and translation, for the average person: of the engine alone, and of the people the page shows. */
import { createHash } from 'node:crypto'
import { measure } from '../person/measure.ts'
import { createPerson } from '../person/person.ts'
import { engine, moves } from './analyse.ts'
import type { Frame } from './mover.ts'
import { PEOPLE, SCENARIOS, type Scenario } from './scenarios.ts'
import { createRig } from './solver.ts'

export const WHO = { engine: engine as unknown as typeof moves, page: moves }

export function fingerprint(name: keyof typeof SCENARIOS, advance: (mover: ReturnType<typeof make>) => Frame, make = moves): string {
  const { script, seconds }: Scenario = SCENARIOS[name]
  const person = createPerson(1, PEOPLE.average)
  const mover = make(createRig(measure(person)), person)
  const sum = createHash('sha256')
  let next = 0
  for (let i = 0; i < seconds * 60; i++) {
    while (next < script.length && script[next].at <= i / 60 + 1e-9) mover.command(script[next++].command)
    const { rotations, translation } = advance(mover).pose
    sum.update(new Float64Array([...rotations.flat(), ...translation]))
  }
  return sum.digest('hex')
}
