/** A slow download of the cut maps can leave the first figure missing when
 * the worker sends the lids and the cloth motion. Both have to survive the wait. */
import { readFile } from 'node:fs/promises'
import { expect, test, vi } from 'vitest'
import { createCharacter } from '../character/character.ts'
import { LONG } from '../character/lists.ts'
import { createPerson } from '../person/person.ts'
import { threaded } from '../three/testing.ts'
import { workshop } from '../three/workshop.ts'
import { take } from '../viewer/person/bench.ts'
import * as builder from '../viewer/person/builder.ts'
import type { Lids } from '../worker/people.ts'
import type { Moves } from './moves.ts'
import { orderFor } from './style.ts'

test('the first person can learn to blink and move before the sleeve maps arrive', async () => {
  const read = globalThis.fetch
  vi.stubGlobal('fetch', (url: string, options?: RequestInit) => String(url).startsWith('file:') ? readFile(new URL(url)).then((bytes) => new Response(new Uint8Array(bytes))) : read(url, options))
  const shop = workshop({ worker: threaded() })
  let lids!: Lids, moves!: Moves
  // Hold only the result that depends on the download. Replay both real
  // worker messages before the page can put the person together.
  const make = vi.spyOn(builder, 'make').mockImplementation((person, later, how) => {
    let done!: () => void
    const learnt = new Promise<void>((yes) => (done = yes))
    const order = shop.make(person, {
      lids(value) { lids = value },
      moves(value) { moves = value; done() },
      untaught: done,
    }, how)
    const built = Promise.all([order.built, learnt]).then(([one]) => {
      later.lids(lids)
      later.moves(moves)
      return one
    })
    return { ...order, built }
  })
  try {
    const person = createPerson(7)
    const { clothes } = createCharacter({ person, clothes: { top: { piece: LONG } } })
    const { built, figure } = await take(orderFor(person, clothes))
    try {
      const left = figure.handOver()
      expect(built.outfit?.long).toBe(true)
      expect(lids).toBeDefined()
      expect(moves).toBeDefined()
      expect(left.lids).toBe(lids)
      expect(left.clothes?.moves).toBe(moves)
    } finally { figure.dispose() }
  } finally {
    make.mockRestore()
    shop.dispose()
    vi.unstubAllGlobals()
  }
})
