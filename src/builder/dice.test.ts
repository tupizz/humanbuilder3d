import { afterEach, expect, it, vi } from 'vitest'
import { createCharacter, type Character } from '../index.ts'
import { dice } from './dice.ts'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

function table() {
  vi.useFakeTimers()
  vi.stubGlobal('window', globalThis)
  const initial = createCharacter({ name: 'Luz', person: { seed: 8 } })
  const prepare = vi.fn(async (_character: Character, _signal: AbortSignal) => {})
  const roll = dice(['clothes'], prepare)
  roll.idle(initial)
  return { roll, initial, prepare }
}

it('only prepares at rest, once, and hands the prepared clothes to the next tap intact', () => {
  const { roll, initial, prepare } = table()
  expect(prepare).not.toHaveBeenCalled()
  vi.runAllTimers()
  expect(prepare).toHaveBeenCalledOnce()
  const [[candidate, signal]] = prepare.mock.calls
  expect(candidate.clothes).not.toEqual(initial.clothes)
  expect(roll.take(initial)).toEqual(candidate)
  roll.clear()
  expect(signal.aborted).toBe(false)
})

it('does not undo an edit to a hidden part even when a roll is in flight', () => {
  const { roll, prepare } = table()
  vi.runAllTimers()
  const next = createCharacter({ person: { seed: 87, age: 32 } })
  expect(roll.take(next).person).toEqual(next.person)
  expect(prepare.mock.calls[0][1].aborted).toBe(true)
})

it('cancels future work on disposal and ignores a rejected prediction', async () => {
  const { roll, initial, prepare } = table()
  roll.clear()
  vi.runAllTimers()
  expect(prepare).not.toHaveBeenCalled()
  prepare.mockRejectedValueOnce(new Error('offline'))
  roll.idle(initial)
  await vi.runAllTimersAsync()
  expect(roll.take(initial)).not.toBe(prepare.mock.calls[0][0])
})
