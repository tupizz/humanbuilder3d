/** What npm knows about the package. It reads and never writes. */
import { createHash } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { early, highest } from './version.ts'

export const NAME = 'humanbuilder3d'
/** the setting npm itself reads, so that both always look at the same place */
export const REGISTRY = (process.env.npm_config_registry ?? process.env.NPM_CONFIG_REGISTRY ?? 'https://registry.npmjs.org/').replace(/\/*$/, '/')
/** npm shows a new version after a few seconds, now and then after minutes */
const PAUSE = Number(process.env.RELEASE_WAIT_MS ?? 5000), LOOKS = 120

export interface Published { version: string; gitHead?: string; dist: { integrity: string; tarball: string } }
export interface Listing { 'dist-tags': Record<string, string>; versions: Record<string, Published>; /** also of the versions that were taken away */ time: Record<string, unknown> }

/** the way npm writes the sha512 of a file */
export const sha512 = (bytes: Uint8Array): string => `sha512-${createHash('sha512').update(bytes).digest('base64')}`

/**
 * An answer, whatever it says. A server that is down is asked four times and then ends the run: silence must never pass for "not there".
 * What writes is sent once, because it may have arrived; the next run looks first and does what is missing.
 */
export async function ask(url: string, init: RequestInit = {}): Promise<Response> {
  let why = ''
  for (let i = 0; i < ((init.method ?? 'GET') === 'GET' ? 4 : 1); i++) {
    if (i) await wait(PAUSE)
    try {
      const answer = await fetch(url, { ...init, signal: AbortSignal.timeout(60_000) })
      if (answer.status < 500 && answer.status !== 429) return answer
      why = `it answers ${answer.status}`
    } catch (error) {
      why = error instanceof Error ? error.message : String(error)
    }
  }
  throw new Error(`${new URL(url).host} does not answer as it should: ${why}. Run the failed jobs again later; what is done already is not done twice.`)
}

/** Every version, or null while the package does not exist. Once all versions are taken away npm still answers, with neither `versions` nor `dist-tags`. */
export async function listing(): Promise<Listing | null> {
  const answer = await ask(REGISTRY + NAME, { headers: { accept: 'application/json', 'cache-control': 'no-cache' } })
  if (answer.status === 404) return null
  if (!answer.ok) throw new Error(`npm answers ${answer.status} for ${NAME}, which says neither yes nor no.`)
  const { versions = {}, 'dist-tags': tags = {}, time = {} } = await answer.json() as Partial<Listing>
  return { versions, 'dist-tags': tags, time }
}
/** the highest version that `version` has to pass: people who install by name are only moved on by a stable one */
export const before = (npm: Listing, version: string): string | undefined => highest(Object.keys(npm.versions).filter((v) => early(version) || !early(v)))
/** npm takes a number once, also when it was taken away */
export const spent = (npm: Listing, version: string): boolean => !npm.versions[version] && npm.time[version] !== undefined
/** one version, looked for again and again until it is there */
export async function arrived(version: string, looks = LOOKS): Promise<{ one: Published; all: Listing }> {
  for (let i = 0; i < looks; i++) {
    if (i) await wait(PAUSE)
    const all = await listing(), one = all?.versions[version]
    if (one) return { one, all: all! }
  }
  throw new Error(`npm does not show ${NAME}@${version} after ${Math.round((PAUSE * looks) / 60_000)} minutes. Look at https://www.npmjs.com/package/${NAME} and run the failed jobs again.`)
}
