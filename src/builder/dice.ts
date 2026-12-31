import { readCharacter, type Character } from '../index.ts'
import { randomize, type Part } from './edit.ts'

/** A roll belongs to one version of the sheet. A tap takes over even an unfinished preparation. */
export function dice(parts: readonly Part[], prepare: (next: Character, signal: AbortSignal) => Promise<void>) {
  let held: { from: Character; next?: Character; stop: AbortController } | undefined
  let timer = 0, idle = 0
  function clear() {
    clearTimeout(timer)
    if (idle) window.cancelIdleCallback(idle)
    idle = 0
    held?.stop.abort()
    held = undefined
  }
  return {
    clear,
    idle(from: Character) {
      if (held?.from === from) return
      clear()
      const stop = new AbortController()
      held = { from, stop }
      const start = () => {
        idle = 0
        if (stop.signal.aborted || !held) return
        const next = readCharacter(randomize(from, parts))
        held.next = next
        void prepare(next, stop.signal).catch(() => { if (held?.stop === stop) clear() })
      }
      timer = window.setTimeout(() => {
        if (window.requestIdleCallback) idle = window.requestIdleCallback(start, { timeout: 1000 })
        else start()
      }, 400)
    },
    take(from: Character) {
      if (held?.from === from && held.next) {
        const { next } = held
        held = undefined
        return next
      }
      clear()
      return randomize(from, parts)
    },
  }
}
