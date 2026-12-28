/** What a failed check says of its value and its limit. */
export interface Failure { name: string; value: number | null; limit: number | null }

export function reading(message = ''): Omit<Failure, 'name'> {
  const found = /expected (-?[\d.e+-]+) to be \w+(?: \w+)* (?:than|to) (-?[\d.e+-]+)/.exec(message)
  return { value: found ? Number(Number(found[1]).toPrecision(5)) : null, limit: found ? Number(found[2]) : null }
}

const off = (f: Failure) => Math.abs((f.value ?? 0) - (f.limit ?? 0))
export const worse = (now: Failure, before: Failure) => off(now) > off(before) + 0.02 * Math.abs(before.value ?? 0)

/** The known failures of whoever is judged: the movement of the page, or with MOVES=engine our old engine alone. */
export const listOf = () => (process.env.MOVES === 'engine' ? 'docs/engine-baseline.json' : 'docs/move-baseline.json')
