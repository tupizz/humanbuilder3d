/** An empty wish changes nothing: every scenario gives the same bytes as the record, which tools/move-golden.ts writes. */
import { describe, expect, test } from 'vitest'
import { fingerprint } from './golden.ts'
import golden from './golden.json' with { type: 'json' }

// another Node may round a sine otherwise, which says nothing about the movement
describe.skipIf(golden.node.split('.')[0] !== process.version.split('.')[0])('an empty wish', () => {
  test.each(Object.entries(golden.page) as [Parameters<typeof fingerprint>[0], string][])('%s', (name, hash) => expect(fingerprint(name, (mover) => mover.advance(1 / 60, {}))).toBe(hash))
})
