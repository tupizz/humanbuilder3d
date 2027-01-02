/** Makes the pages of the site for Vite: in development when they are asked for, in the build all at once. The library is reached only by its public names. */
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { REPO } from './address.ts'
import { docPage, searchIndex } from './docs/page.ts'
import { examplesPage, MAIN } from './examples/page.ts'
import { homePage } from './home/page.ts'
import { demoPage } from './demo-page.ts'
import { plain, read, root } from './markdown.ts'
import { BY_NAME, ON_NPM } from '../tools/library/install.ts'
import { schemaText } from '../tools/library/schema.ts'
import { addressOf, docs, DOCS, EXAMPLES } from './pages.ts'

/** Address to page. `/docs` is the file docs/index.html, so that the pages below it have a folder. */
const PAGES: Record<string, () => string> = {
  '/': () => homePage('en'),
  '/pt': () => homePage('pt'),
  '/demo': demoPage,
  '/examples': examplesPage,
  ...Object.fromEntries(docs.flatMap((d) => [[d.path, () => docPage(d, 'en')], ...(d.pt ? [[`/pt${d.path}`, () => docPage(d, 'pt')]] : [])])),
}
const fileOf = (path: string) => (path === '/' ? 'index.html' : path === '/docs' || path === '/pt/docs' || path === '/pt' ? `${path.slice(1)}/index.html` : `${path.slice(1)}.html`)

const example = (name: (typeof EXAMPLES)[number]) => `## ${name}\n\n${REPO}/tree/main/examples/${name}\n\n${MAIN[name].map((f) => `\`${f}\`:\n\n\`\`\`${f.split('.').at(-1)}\n${read(`examples/${name}/${f}`).trimEnd()}\n\`\`\`\n`).join('\n')}`
/** What agents read: every page as Markdown, and one list of them. */
const TEXTS: Record<string, () => string> = {
  ...Object.fromEntries(docs.flatMap((d) => [[`${d.path}.md`, () => plain(d.file, 'en')], ...(d.pt ? [[`/pt${d.path}.md`, () => plain(d.pt!.file, 'pt')]] : [])])),
  '/examples.md': () => `${plain('examples/README.md', 'en')}\n${EXAMPLES.map(example).join('\n')}`,
  '/docs/search.json': () => JSON.stringify(searchIndex('en')),
  '/pt/docs/search.json': () => JSON.stringify(searchIndex('pt')),
  '/schema/character-1.json': () => schemaText(1),
  '/schema/character-2.json': () => schemaText(2),
  '/robots.txt': () => 'User-agent: *\nDisallow: /\n',
  '/llms.txt': () => `# humanbuilder3d

> A TypeScript library that makes 3D people for three.js in the browser. Adults from 18 to 90. It needs three.js 0.187 or 0.188 and a WebGPURenderer, which also runs on WebGL 2.

${ON_NPM ? `Install: \`${BY_NAME}\`` : 'The package comes to npm with version 0.1.0. Until then, build it from the repository as [Install](/docs/install.md) says.'}

## Local MCP server

- [Local character tools](/docs/agents.md) for Claude Code, Codex and Cursor. Use a source checkout to create and edit a character, open or save its JSON file, and return portraits or movement frames from headless Chromium.

${DOCS.map((g) => `## ${g.group}\n\n${g.pages.filter((d) => d.path !== '/docs/agents').map((d) => `- [${d.name}](${d.path}.md)`).join('\n')}`).join('\n\n')}

## Examples

- [Five small projects](/examples.md)

## Em português

${docs.filter((d) => d.pt).map((d) => `- [${d.pt!.name}](${addressOf(d, 'pt')}.md)`).join('\n')}
`,
}
const typeOf = (path: string) => (path.endsWith('.json') ? 'application/json' : path.endsWith('.md') ? 'text/markdown; charset=utf-8' : 'text/plain; charset=utf-8')

export function site(): Plugin {
  const ids = new Map(Object.keys(PAGES).map((path) => [join(root, fileOf(path)), path]))
  return {
    name: 'site',
    enforce: 'pre',
    config: (_, { command }) => ({
      appType: 'mpa',
      resolve: { alias: [{ find: /^humanbuilder3d\/early$/, replacement: join(root, 'src/early.ts') }, { find: /^humanbuilder3d\/three$/, replacement: join(root, 'src/three/index.ts') }, { find: /^humanbuilder3d$/, replacement: join(root, 'src/index.ts') }] },
      // a picture in the text of a page comes again with every visit
      ...(command === 'build' && { build: { assetsInlineLimit: (file: string) => (file.endsWith('.webp') ? false : undefined), rolldownOptions: { input: [...ids.keys()] } } }),
    }),
    resolveId: (id) => (ids.has(id) ? id : undefined),
    load(id) {
      const path = ids.get(id)
      return path && PAGES[path]()
    },
    // The scene is a chain: page, three.js, worker, data. Told of all of it at once, the browser fetches it side by side.
    transformIndexHtml: { order: 'post', handler: (html, { bundle, path }) => {
      if (!bundle || !/^\/(index|demo|pt\/index)\.html$/.test(path)) return html
      const files = Object.values(bundle), scripts = new Set<string>(), want = (name: string) => {
        const chunk = bundle[name]
        if (chunk?.type !== 'chunk' || scripts.has(name)) return
        scripts.add(name)
        chunk.imports.forEach(want)
      }
      files.filter((f) => f.type === 'chunk' && f.name === (path === '/demo.html' ? 'demo' : 'scene')).forEach((f) => want(f.fileName))
      // hands on bodies are for the life tab alone, which asks for them itself
      const data = files.filter((f) => f.type === 'asset' && /\.bin$|\/people-[\w-]+\.js$/.test(f.fileName) && !/\/fits-/.test(f.fileName)).map((f) => f.fileName)
      return html.replace('</body>', `  <script type="application/json" id="soon">${JSON.stringify({ scripts: [...scripts].map((f) => `/${f}`), data: data.map((f) => `/${f}`) })}</script>\n  </body>`)
    } },
    generateBundle() {
      // the plugin also runs for the workers, which have no pages
      if (this.environment?.name && this.environment.name !== 'client') return
      for (const [path, text] of Object.entries(TEXTS)) this.emitFile({ type: 'asset', fileName: path.slice(1), source: text() })
    },
    configureServer(server) {
      server.middlewares.use(async (request, reply, next) => {
        const path = decodeURIComponent(request.url!.split('?')[0]).replace(/(.)\/$/, '$1').replace(/\.html$/, '')
        try {
          if (TEXTS[path]) {
            reply.setHeader('content-type', typeOf(path))
            return void reply.end(TEXTS[path]())
          }
          if (!PAGES[path]) return next()
          reply.setHeader('content-type', 'text/html; charset=utf-8')
          reply.end(await server.transformIndexHtml(`/${fileOf(path)}`, PAGES[path](), request.originalUrl))
        } catch (error) {
          next(error)
        }
      })
    },
  }
}
