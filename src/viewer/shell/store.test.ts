import { afterEach, expect, it, vi } from 'vitest'
import { wishOf } from '../person/feelings.ts'
import { createStore } from './store.ts'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

it('an expression that came with the address is still there after another person and another age', () => {
  vi.useFakeTimers()
  const place = { search: '?view=face&s=77231&mood=laugh&force=0.8' }
  vi.stubGlobal('location', place)
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('history', { replaceState: (_: unknown, __: string, to: string) => (place.search = to) })
  const store = createStore()
  store.shuffle()
  store.set({ age: 62 })
  vi.advanceTimersByTime(1000)
  expect(new URLSearchParams(place.search).get('s')).toBe(String(store.get().seed))
  expect(wishOf(new URLSearchParams(place.search))).toEqual({ mood: 'laugh', amount: 0.8 })
})
