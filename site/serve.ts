/** Serves the built site as the host will: addresses without endings, text compressed, files with a hash in their name kept for good. */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer, type ServerResponse } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { gzipSync } from 'node:zlib'

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.bin': 'application/octet-stream' }
const packed = new Map<string, Buffer>()

/** A slow line shared by all that is asked for: a browser that slows its page leaves the workers of that page at full speed, and does not count what they fetch. */
export interface Line { bitsPerSecond: number; delay: number; /** what went through it so far */ bytes: number }

export async function serve(folder: string, port = 0, line?: Line): Promise<{ base: string; close(): void }> {
  let free = 0
  const slowly = async (reply: ServerResponse, whole: Buffer) => {
    await wait(line!.delay)
    for (let at = 0; at < whole.length && !reply.destroyed; at += 16384) {
      const part = whole.subarray(at, at + 16384), now = performance.now()
      free = Math.max(free, now) + (part.length * 8000) / line!.bitsPerSecond
      await wait(free - now)
      line!.bytes += part.length
      reply.write(part)
    }
    reply.end()
  }
  const server = createServer((request, reply) => {
    const path = normalize(decodeURIComponent(new URL(request.url!, 'http://x').pathname)), at = [path, `${path}.html`, join(path, 'index.html')].map((p) => join(folder, p)).find((p) => existsSync(p) && statSync(p).isFile())
    if (!at) return void reply.writeHead(404).end('not found')
    const type = TYPES[extname(at)] ?? 'application/octet-stream', size = statSync(at).size
    reply.setHeader('content-type', type)
    reply.setHeader('cache-control', path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate')
    if (/^text|json/.test(type)) {
      if (!packed.has(at)) packed.set(at, gzipSync(readFileSync(at)))
      reply.setHeader('content-encoding', 'gzip')
      return void (line ? slowly(reply, packed.get(at)!) : reply.end(packed.get(at)))
    }
    const [, from, to] = request.headers.range?.match(/bytes=(\d+)-(\d*)/) ?? []
    if (from !== undefined) {
      const start = Number(from), end = to ? Number(to) : size - 1
      reply.writeHead(206, { 'content-range': `bytes ${start}-${end}/${size}`, 'accept-ranges': 'bytes', 'content-length': end - start + 1 })
      return void (line ? slowly(reply, readFileSync(at).subarray(start, end + 1)) : createReadStream(at, { start, end }).pipe(reply))
    }
    reply.setHeader('content-length', size)
    if (line) slowly(reply, readFileSync(at))
    else createReadStream(at).pipe(reply)
  })
  await new Promise<void>((ok) => server.listen(port, '127.0.0.1', ok))
  return { base: `http://127.0.0.1:${(server.address() as { port: number }).port}`, close: () => { server.closeAllConnections(); server.close() } }
}
if (import.meta.main) console.log((await serve(join(import.meta.dirname, '../dist'), Number(process.argv[2] ?? 4173))).base)
