/** The terms of what other people made, gathered in one file for the package and for the public page. */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'

const root = join(import.meta.dirname, '../..'), text = (file: string) => readFileSync(join(root, file), 'utf8').trim()
export const filesOf = (dir: string): string[] => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? filesOf(`${dir}/${f.name}`) : [`${dir}/${f.name}`])).sort()

/** The texts in docs/licences, and every LICENSE-*.txt that lies beside data in src. three.js and the letters of the start are on the page and not in the package. */
export const licenses = (onPage: boolean): string[] => [...filesOf('docs/licences').filter((f) => onPage || !/\/(three|anton|bricolage-grotesque)\.txt$/.test(f)), ...filesOf('src').filter((f) => /\/LICENSE[^/]*\.txt$/.test(f))]
const partsOf = (onPage: boolean): string[] => [...(onPage ? ['LICENSE'] : []), 'NOTICE', ...(onPage ? ['THIRD_PARTY.md'] : []), ...licenses(onPage)]
export const notices = (onPage: boolean): string => `${partsOf(onPage).map(text).join(`\n\n${'='.repeat(100)}\n\n`)}\n`

// ---- the same texts as a page that a phone can read

const NAMES: Record<string, string> = {
  'anton.txt': 'Anton', 'bricolage-grotesque.txt': 'Bricolage Grotesque', LICENSE: 'humanbuilder3d', NOTICE: 'Notice', 'THIRD_PARTY.md': 'Where the data comes from',
  'cc-by-4.0.txt': 'Creative Commons Attribution 4.0', 'data.txt': 'Open data', 'gnm-head.txt': 'GNM Head', 'mhr.txt': 'MHR', 'three.txt': 'three.js', 'LICENSE-staystill.txt': 'StayStill', 'LICENSE-CMU.txt': 'CMU motion capture', 'LICENSE-Bath.txt': 'Pointing of 23 people', 'LICENSE-Rocketbox.txt': 'Microsoft Rocketbox',
}
const base = (file: string) => file.split('/').pop()!
const safe = (words: string) => words.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const linked = (words: string) => safe(words).replace(/https?:\/\/[^\s<]*[^\s<.,;:)]/g, (url) => `<a href="${url}">${url}</a>`)

/** Lines that were only broken to fit eighty letters run on; a line that ends early ends there on purpose. */
export function flowed(words: string): { indent: number; words: string }[] {
  return words.split(/\n\s*\n/).flatMap((part) => {
    const lines = part.split('\n').filter((l) => l.trim()), width = Math.max(0, ...lines.map((l) => l.length)), out: { indent: number; words: string }[] = []
    lines.forEach((line, i) => {
      const before = lines[i - 1], first = line.trim().split(/\s+/)[0]
      const goesOn = before !== undefined && !/^([-*]$|[-*=]{3,}|\(?\w{1,3}[.)]$)/.test(first) && !/[=-]{5,}\s*$/.test(before) && !/\S {2,}\S/.test(line.trim()) && before.length + 1 + first.length > width - 6
      if (goesOn) out.at(-1)!.words += ` ${line.trim()}`
      else out.push({ indent: line.search(/\S/), words: line.trim() })
    })
    return out
  })
}
const letter = (words: string) => flowed(words).map((p) => (/^[=-]{5,}$/.test(p.words) ? '<hr>' : `<p${p.indent ? ` style="margin-left:${(Math.min(p.indent, 8) * 0.3).toFixed(1)}em"` : ''}>${linked(p.words)}</p>`)).join('\n')

/** The little Markdown that THIRD_PARTY.md uses; each row of its table becomes a list, because six columns do not fit a phone. */
function markdown(words: string): string {
  const inline = (s: string) => safe(s).replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
  return words.split(/\n\s*\n/).map((part) => {
    if (part.startsWith('#')) return part.startsWith('# ') ? '' : `<h3>${inline(part.replace(/^#+ /, ''))}</h3>`
    if (!part.startsWith('|')) return `<p>${inline(part.replace(/\n/g, ' '))}</p>`
    const [names, , ...rows] = part.split('\n').map((l) => l.split('|').slice(1, -1).map((c) => inline(c.trim())))
    return rows.map((row) => `<dl>${row.map((cell, i) => `<dt>${names[i]}</dt><dd>${cell}</dd>`).join('')}</dl>`).join('\n')
  }).join('\n')
}

export const noticesPage = (): string => {
  const parts = partsOf(true).map((file) => ({ id: base(file).replace(/\W+/g, '-').toLowerCase(), name: NAMES[base(file)] ?? base(file), body: file.endsWith('.md') ? markdown(text(file)) : letter(text(file)) }))
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>Licenses - humanbuilder3d</title>
    <link rel="icon" href="data:,">
    <style>
      :root { color-scheme: light; font: 16px/1.5 -apple-system, BlinkMacSystemFont, system-ui, sans-serif; color: #1d1c1a; background: #f7f6f3; }
      body { max-width: 40rem; margin: 0 auto; padding: 24px 16px 64px; overflow-wrap: anywhere; }
      h1 { font-size: 28px; margin: 0 0 12px; }
      h2 { font-size: 21px; margin: 48px 0 12px; }
      h3 { font-size: 17px; margin: 28px 0 8px; }
      p { margin: 0 0 12px; }
      a { color: inherit; }
      nav a { display: flex; align-items: center; min-height: 44px; border-bottom: 1px solid #dedbd5; text-decoration: none; }
      code { font: 15px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; }
      dl { margin: 0 0 16px; padding: 12px 0 0; border-top: 1px solid #dedbd5; }
      dt { font-size: 15px; color: #66625b; }
      dd { margin: 0 0 8px; }
      hr { border: 0; border-top: 1px solid #dedbd5; margin: 20px 0; }
    </style>
  </head>
  <body>
    <h1>Licenses</h1>
    <nav>${parts.map((p) => `<a href="#${p.id}">${p.name}</a>`).join('')}</nav>
${parts.map((p) => `    <section id="${p.id}">\n<h2>${p.name}</h2>\n${p.body}\n    </section>`).join('\n')}
  </body>
</html>
`
}

/** Low on the left of the scene, just above the panel, like the credit of a map. It holds on to the top of the panel, which is not equally high on every tab. */
const LINK = `<a id="licenses" href="/licenses"></a>
    <style>
      #sheet { anchor-name: --panel; }
      #licenses { position: absolute; left: 12px; bottom: var(--sheet); margin-bottom: 10px; display: flex; align-items: center; height: 44px; padding: 0 14px; border-radius: 999px; background: rgb(247 246 243 / 0.85); color: var(--ink); text-decoration: none; }
      @supports (bottom: anchor(--panel top)) { #licenses { bottom: anchor(--panel top, var(--sheet)); } }
      #licenses::before { content: 'Licenses'; }
      :lang(pt) #licenses::before { content: 'Licenças'; }
      #licenses:is(:hover, :focus-visible) { text-decoration: underline; }
      #sheet[hidden] ~ #licenses { display: none; }
    </style>`
const BEFORE = '<div id="sheet"><div id="panel"></div></div>'

/** Puts licenses.html and licenses.txt beside the page and a link to them in the scene, because Vite packs the data and leaves their terms behind. */
export const noticesOnPage = (): Plugin => ({
  name: 'notices',
  configureServer: (server) => {
    server.middlewares.use('/licenses.txt', (_, answer) => void answer.setHeader('content-type', 'text/plain; charset=utf-8').end(notices(true)))
    server.middlewares.use('/licenses', (_, answer) => void answer.setHeader('content-type', 'text/html; charset=utf-8').end(noticesPage()))
  },
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'licenses.txt', source: `\uFEFF${notices(true)}` })
    this.emitFile({ type: 'asset', fileName: 'licenses.html', source: noticesPage() })
  },
  transformIndexHtml: {
    order: 'pre',
    handler: (html, { filename }) => {
      if (filename !== join(root, 'demo.html')) return html
      const [head, tail] = html.split(BEFORE)
      if (tail === undefined) throw new Error('site/demo.html has no panel to put the link to the licenses above: mend tools/library/notices.ts')
      return `${head.replace('</head>', '  <link rel="license" href="/licenses" />\n  </head>')}${BEFORE}\n    ${LINK}${tail}`
    },
  },
})
