/** node site/links.ts : opens every address of the built site directly, as the server will give it, and follows every link, picture and part of a page. */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const dist = join(import.meta.dirname, '../dist'), files = (readdirSync(dist, { recursive: true }) as string[]).filter((f) => statSync(join(dist, f)).isFile())
/** The file behind an address, with the endings left out as `cleanUrls` does. */
const behind = (path: string) => [path, `${path}.html`, join(path, 'index.html')].map((p) => p.replace(/^\//, '')).find((p) => files.includes(p))
const wrong: string[] = []
let count = 0
const follow = (from: string, to: string) => {
  if (/^(data:|mailto:|https?:)/.test(to)) return
  count++
  const [address, part] = to.split('#'), path = address.split('?')[0], file = path ? behind(new URL(path, `https://x/${from}`).pathname) : from
  if (!file || !existsSync(join(dist, file))) return void wrong.push(`${from}: ${to}`)
  if (part && file.endsWith('.html') && !readFileSync(join(dist, file), 'utf8').includes(`id="${decodeURIComponent(part)}"`)) wrong.push(`${from}: ${to} has no such part`)
}
for (const file of files) {
  const text = () => readFileSync(join(dist, file), 'utf8')
  if (file.endsWith('.html')) for (const [, to] of text().matchAll(/\s(?:href|src|poster)="([^"]+)"/g)) follow(file, to.replace(/&amp;/g, '&'))
  if (file.endsWith('.html')) for (const [, list] of text().matchAll(/id="soon">(.*?)<\/script>/g)) for (const to of Object.values(JSON.parse(list) as Record<string, string[]>).flat()) follow(file, to)
  if (/\.(md|txt)$/.test(file) && file !== 'licenses.txt') for (const [, to] of text().replace(/^```[^]*?^```$/gm, '').matchAll(/\]\(([^)\s]+)\)/g)) follow(file, to.split('#')[0] || file)
}
console.log(`${files.filter((f) => f.endsWith('.html')).length} pages, ${count} links`)
if (wrong.length) console.error([...new Set(wrong)].join('\n')), process.exit(1)
