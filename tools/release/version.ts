/** Versions as https://semver.org has them, without the part behind a plus, which npm drops. */
interface Version { numbers: number[]; before: string[] }

export function parse(text: string): Version {
  const m = text.match(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][\da-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][\da-zA-Z-]*))*))?$/)
  if (!m) throw new Error(`${JSON.stringify(text)} is not a version such as 0.2.0 or 0.2.0-beta.1`)
  return { numbers: m.slice(1, 4).map(Number), before: m[4]?.split('.') ?? [] }
}
/** 0.2.0-beta.1 comes before 0.2.0 */
export const early = (version: string): boolean => parse(version).before.length > 0
/** what `npm install humanbuilder3d` gives is latest; whoever wants to try something early asks for @next */
export const tagOf = (version: string): 'latest' | 'next' => (early(version) ? 'next' : 'latest')

export function compare(one: string, other: string): number {
  const a = parse(one), b = parse(other)
  for (let i = 0; i < 3; i++) if (a.numbers[i] !== b.numbers[i]) return a.numbers[i] - b.numbers[i]
  if (!a.before.length || !b.before.length) return b.before.length - a.before.length
  for (let i = 0; i < Math.min(a.before.length, b.before.length); i++) {
    const [x, y] = [a.before[i], b.before[i]], [n, m] = [x, y].map((s) => /^\d+$/.test(s))
    if (x === y) continue
    if (n && m) return +x - +y
    if (n !== m) return n ? -1 : 1
    return x < y ? -1 : 1
  }
  return a.before.length - b.before.length
}
export const highest = (versions: string[]): string | undefined => versions.toSorted(compare).at(-1)

/** `how` is patch, minor, major or the version itself. From 0.2.0-beta.1, patch and minor both lead to 0.2.0. */
export function next(from: string, how: string): string {
  const { numbers: [major, minor, patch], before } = parse(from), open = before.length > 0
  if (how === 'major') return open && !minor && !patch ? `${major}.0.0` : `${major + 1}.0.0`
  if (how === 'minor') return open && !patch ? `${major}.${minor}.0` : `${major}.${minor + 1}.0`
  if (how === 'patch') return `${major}.${minor}.${open ? patch : patch + 1}`
  if (compare(how, from) <= 0) throw new Error(`${how} does not come after ${from}`)
  return how
}
