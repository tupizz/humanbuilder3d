/**
 * npm and GitHub, played by one small server on this computer, for the tests and the rehearsal of a release.
 * It takes what is published, refuses what npm refuses, and with `pass` asks the real npm for every other package. Nothing is ever sent there.
 * `fault` breaks it in the ways a release has to survive.
 */
import { createHash } from 'node:crypto'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'

export const TOKEN = 'only-for-the-rehearsal'
const NPM = 'https://registry.npmjs.org'

interface Release { id: number; tag_name: string; target_commitish: string; name: string; body: string; draft: boolean; prerelease: boolean; make_latest?: string; upload_url: string; assets: { id: number; name: string; size: number; state: string; bytes: Buffer }[] }
interface Listing { name: string; 'dist-tags': Record<string, string>; versions: Record<string, { version: string; dist: { integrity: string; tarball: string } }>; time: Record<string, string> }

export interface Fault {
  /** npm answers nothing but 503 */
  down?: boolean
  /** npm takes the package and hangs up before it says so */
  hangUp?: boolean
  /** npm shows a new version only from this many looks on */
  late?: number
  /** the first request to GitHub whose method and address hold these words ends in an error */
  github?: string
}

const all = async (q: IncomingMessage) => { const parts: Buffer[] = []; for await (const p of q) parts.push(p as Buffer); return Buffer.concat(parts) }

export async function fake({ pass = false, repo = 'tupizz/humanbuilder3d' } = {}) {
  const packages = new Map<string, Listing>(), files = new Map<string, Buffer>(), refs = new Map<string, string>(), releases: Release[] = []
  const log: string[] = [], state = { fault: {} as Fault, private: false, looks: 0 }
  let ids = 1

  const server = createServer(async (q, a) => {
    const url = new URL(q.url!, 'http://x'), path = decodeURIComponent(url.pathname), body = await all(q)
    const json = (code: number, value: unknown) => void a.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(value))
    const known = q.headers.authorization === `Bearer ${TOKEN}`

    // ---- GitHub
    if (path.startsWith('/github/')) {
      const at = path.slice(`/github/repos/${repo}`.length), said = `${q.method} ${at}`
      if (q.method !== 'GET') log.push(said)
      if (state.fault.github && said.startsWith(state.fault.github)) return state.fault.github = undefined, json(500, { message: 'broken on purpose' })
      if (!known) return json(401, { message: 'Bad credentials' })
      const shown = ({ assets, ...r }: Release) => ({ ...r, assets: assets.map(({ bytes: _, ...one }) => one) })
      let m: RegExpMatchArray | null
      if (said === 'GET ') return json(200, { full_name: repo, private: state.private })
      if ((m = said.match(/^GET \/git\/ref\/(tags\/.+)$/))) return refs.has(m[1]) ? json(200, { ref: `refs/${m[1]}`, object: { type: 'commit', sha: refs.get(m[1]) } }) : json(404, { message: 'Not Found' })
      if (said === 'POST /git/refs') {
        const { ref, sha } = JSON.parse(body.toString()) as { ref: string; sha: string }, name = ref.slice(5)
        return refs.has(name) ? json(422, { message: 'Reference already exists' }) : (refs.set(name, sha), json(201, { ref }))
      }
      if ((m = said.match(/^GET \/releases\/tags\/(.+)$/))) { const r = releases.find((r) => r.tag_name === m![1] && !r.draft); return r ? json(200, shown(r)) : json(404, { message: 'Not Found' }) }
      if (said === 'GET /releases') return json(200, releases.map(shown))
      if (said === 'POST /releases') {
        const id = ids++, r: Release = { draft: false, prerelease: false, ...JSON.parse(body.toString()), id, upload_url: `${address()}/github/repos/${repo}/upload/${id}/assets{?name,label}`, assets: [] }
        return releases.push(r), json(201, shown(r))
      }
      if ((m = said.match(/^POST \/upload\/(\d+)\/assets$/))) {
        const r = releases.find((r) => r.id === +m![1])!, name = url.searchParams.get('name')!
        if (r.assets.some((f) => f.name === name)) return json(422, { message: 'already_exists' })
        return r.assets.push({ id: ids++, name, size: body.length, state: 'uploaded', bytes: body }), json(201, {})
      }
      if ((m = said.match(/^DELETE \/releases\/assets\/(\d+)$/))) { for (const r of releases) r.assets = r.assets.filter((f) => f.id !== +m![1]); return void a.writeHead(204).end() }
      if ((m = said.match(/^PATCH \/releases\/(\d+)$/))) { const r = releases.find((r) => r.id === +m![1])!; return Object.assign(r, JSON.parse(body.toString())), json(200, shown(r)) }
      return json(404, { message: `the rehearsal does not know ${said}` })
    }

    // ---- npm
    if (state.fault.down) return json(503, { error: 'broken on purpose' })
    if (files.has(path)) return void a.writeHead(200, { 'content-type': 'application/octet-stream' }).end(files.get(path))
    const name = path.slice(1), mine = packages.get(name)
    if (q.method === 'PUT') {
      if (!known) return json(401, { error: 'You must be logged in to publish packages.' })
      const sent = JSON.parse(body.toString()) as Listing & { _attachments: Record<string, { data: string }> }
      const [version] = Object.keys(sent.versions), [file] = Object.values(sent._attachments), bytes = Buffer.from(file.data, 'base64')
      if (mine?.versions[version]) return json(403, { error: `You cannot publish over the previously published versions: ${version}.` })
      add(name, version, sent.versions[version], bytes, Object.keys(sent['dist-tags'])[0])
      log.push(`published ${name}@${version} as ${Object.keys(sent['dist-tags'])[0]}`)
      if (state.fault.hangUp) return state.fault.hangUp = undefined, void q.socket.destroy()
      return json(201, { success: true })
    }
    if (q.method === 'GET' && mine) {
      if (!state.fault.late) return json(200, mine)
      state.fault.late--
      const last = Object.keys(mine.versions).at(-1)!, { [last]: _, ...before } = mine.versions
      return Object.keys(before).length ? json(200, { ...mine, versions: before }) : json(404, { error: 'Not found' })
    }
    if (!pass || name === 'humanbuilder3d') return json(404, { error: 'Not found' })
    const r = await fetch(NPM + q.url, { headers: { accept: q.headers.accept ?? '*/*' } })
    a.writeHead(r.status, { 'content-type': r.headers.get('content-type') ?? 'application/json' }).end(Buffer.from(await r.arrayBuffer()))
  })
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  const address = () => `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  function add(name: string, version: string, manifest: object, bytes: Buffer, tag = 'latest') {
    const path = `/${name}/-/${name}-${version}.tgz`, listing = packages.get(name) ?? { name, 'dist-tags': {}, versions: {}, time: {} }
    files.set(path, bytes)
    listing.versions[version] = { ...manifest, version, dist: { integrity: `sha512-${createHash('sha512').update(bytes).digest('base64')}`, tarball: address() + path } }
    listing['dist-tags'][tag] = version
    listing['dist-tags'].latest ??= version
    listing.time[version] = new Date().toISOString()
    packages.set(name, listing)
  }
  return {
    address: address(), log, refs, releases, state, packages, add,
    published: () => log.filter((l) => l.startsWith('published')),
    /** what the scripts read to find the two servers, and nothing of the person who runs this */
    env: { npm_config_registry: `${address()}/`, GITHUB_API_URL: `${address()}/github`, GITHUB_REPOSITORY: repo, GITHUB_TOKEN: TOKEN },
    close: () => new Promise<void>((ok) => { server.closeAllConnections(); server.close(() => ok()) }),
  }
}
export type Fake = Awaited<ReturnType<typeof fake>>
