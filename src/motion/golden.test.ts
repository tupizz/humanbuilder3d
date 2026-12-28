/** An empty wish changes nothing: every scenario gives the same bytes as the record, which tools/move-golden.ts writes. */
import { describe, expect, test } from 'vitest'
import { fingerprint, WHO } from './golden.ts'
import golden from './golden.json' with { type: 'json' }


// another Node may round a sine otherwise, which says nothing about the engine
describe.skipIf(golden.node.split('.')[0] !== process.version.split('.')[0])('an empty wish', () => {
  describe.each(Object.keys(WHO) as (keyof typeof WHO)[])('%s', (who) => {
    const scenarios = Object.entries(golden[who]) as [Parameters<typeof fingerprint>[0], string][]
    test.each(scenarios)('%s', (name, hash) => expect(fingerprint(name, (mover) => mover.advance(1 / 60, {}), WHO[who])).toBe(hash))
  })
})
