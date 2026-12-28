/** The terms of what other people made, gathered in one file for the package and for the public page. */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'

const root = join(import.meta.dirname, '../..'), text = (file: string) => readFileSync(join(root, file), 'utf8').trim()
export const filesOf = (dir: string): string[] => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? filesOf(`${dir}/${f.name}`) : [`${dir}/${f.name}`])).sort()

/** The texts in docs/licences, and every LICENSE-*.txt that lies beside data in src. three.js counts only where it is packed too. */
export const licences = (withThree: boolean): string[] => [...filesOf('docs/licences').filter((f) => withThree || !f.endsWith('/three.txt')), ...filesOf('src').filter((f) => /\/LICENSE[^/]*\.txt$/.test(f))]
export const notices = (withThree: boolean): string => `${[...(withThree ? ['LICENSE'] : []), 'NOTICE', ...(withThree ? ['THIRD_PARTY.md'] : []), ...licences(withThree)].map(text).join(`\n\n${'='.repeat(100)}\n\n`)}\n`

const LINK = `<a id="licences" href="./licences.txt"></a>
    <style>
      #licences { display: grid; place-items: center; width: max-content; min-height: 44px; margin: 0 auto; padding: 0 12px; font-size: 12px; color: inherit; opacity: 0.6; text-decoration: none; }
      #licences::before { content: 'Licenses'; }
      :lang(pt) #licences::before { content: 'Licenças'; }
      #licences:is(:hover, :focus-visible) { opacity: 1; text-decoration: underline; }
    </style>`

/** Puts licences.txt beside the page and a quiet link to it at the end of the sheet, because Vite packs the data and leaves their terms behind. */
export const noticesOnPage = (): Plugin => ({
  name: 'notices',
  configureServer: (server) => void server.middlewares.use('/licences.txt', (_, answer) => void answer.setHeader('content-type', 'text/plain; charset=utf-8').end(notices(true))),
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'licences.txt', source: `\uFEFF${notices(true)}` })
  },
  transformIndexHtml: {
    order: 'pre',
    handler: (html, { filename }) => {
      if (filename !== join(root, 'index.html')) return html
      const [head, tail] = html.split('<div id="panel"></div>')
      if (tail === undefined) throw new Error('index.html has no panel to put the link to the licences under: mend tools/library/notices.ts')
      return `${head.replace('</head>', '  <link rel="license" href="./licences.txt" />\n  </head>')}<div id="panel"></div>\n    ${LINK}${tail}`
    },
  },
})
