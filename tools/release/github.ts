/** The little of GitHub that a release needs, asked over HTTP so that the rehearsal can answer. */
import { ask, NAME } from './npm.ts'

export const REPO = process.env.GITHUB_REPOSITORY ?? 'tupizz/humanbuilder3d'
export interface Release { id: number; tag_name: string; draft: boolean; upload_url: string; assets: { id: number; name: string; size: number; state: string }[] }
export const filesOf = (version: string): string[] => [`${NAME}-${version}.tgz`, `${NAME}-${version}.tgz.sha512`]

/** GitHub understood and says no, so asking again changes nothing. */
export class Refused extends Error {}

/** null for 404; anything else that is not a yes ends the run */
export async function github<T>(method: string, path: string, body?: object | Uint8Array): Promise<T | null> {
  const whole = path.startsWith('http') ? path : `${process.env.GITHUB_API_URL ?? 'https://api.github.com'}/repos/${REPO}${path}`, bytes = body instanceof Uint8Array
  const answer = await ask(whole, {
    method, body: bytes ? body as Uint8Array<ArrayBuffer> : body && JSON.stringify(body),
    headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'x-github-api-version': '2022-11-28', ...(body && { 'content-type': bytes ? 'application/octet-stream' : 'application/json' }) },
  })
  if (answer.status === 404 && method === 'GET') return null
  if (!answer.ok) throw new Refused(`GitHub answers ${answer.status} to ${method} ${path}: ${(await answer.text()).slice(0, 300)}`)
  return answer.status === 204 ? null : await answer.json() as T
}
/** the commit a tag stands on */
export async function tagged(version: string): Promise<string | undefined> {
  const ref = await github<{ object: { type: string; sha: string } }>('GET', `/git/ref/tags/v${version}`)
  if (ref?.object.type !== 'tag') return ref?.object.sha
  return (await github<{ object: { sha: string } }>('GET', `/git/tags/${ref.object.sha}`))?.object.sha
}
