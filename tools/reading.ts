/** What a failed check says of its value and its limit. */
export interface Failure { name: string; value: number | null; limit: number | null }

export function reading(message = ''): Omit<Failure, 'name'> {
  const found = /expected (-?[\d.e+-]+) to be \w+(?: \w+)* (?:than|to) (-?[\d.e+-]+)/.exec(message)
  return { value: found ? Number(Number(found[1]).toPrecision(5)) : null, limit: found ? Number(found[2]) : null }
}

const off = (f: Failure) => Math.abs((f.value ?? 0) - (f.limit ?? 0))
export const worse = (now: Failure, before: Failure) => off(now) > off(before) + 0.02 * Math.abs(before.value ?? 0)
