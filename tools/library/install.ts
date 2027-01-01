/**
 * How somebody gets the package: what the pages, the examples and the site say about it, before it is on npm and after.
 * On the day it is there, and installs by its name in an empty project, set ON_NPM to true and run this, which writes the pages and the examples:
 *
 *   node tools/library/install.ts
 *
 * docs/releasing.md says when. Afterwards the words of before can go.
 */
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { REPO } from '../../site/address.ts'

export const ON_NPM: boolean = false

const root = join(import.meta.dirname, '../..')
export const BY_NAME = 'npm install humanbuilder3d three@0.188'
/** In the folder of a project. With `install-links` npm copies the package; a link would find a second three.js in the repository. */
export const BUILT = `git clone --depth 1 ${REPO} ../humanbuilder3d
npm ci --prefix ../humanbuilder3d
npm run library --prefix ../humanbuilder3d
npm config set install-links=true --location=project
npm install three@0.188 ../humanbuilder3d/dist-lib`
/** What starts an example. Until the package is on npm, an example takes the one that its own repository builds. */
export const example = (name: string, run: string, onNpm = ON_NPM) => onNpm
  ? `git clone --depth 1 ${REPO}\ncd humanbuilder3d/examples/${name}\nnpm install\n${run}`
  : `git clone --depth 1 ${REPO}\ncd humanbuilder3d\nnpm ci\nnpm run library\ncd examples/${name}\nnpm install\n${run}`

/** Page by page, what stands there before and after. */
const PAGES: Record<string, [before: string, after: string][]> = {
  'README.md': [[`The package comes to npm with version 0.1.0.\nUntil then, build it with Node.js 22.18 or later. In the folder of your project:\n\n\`\`\`sh\n${BUILT}\n`, `\`\`\`sh\n${BY_NAME}\n`]],
  'docs/install.md': [
    [`The package comes to npm with version 0.1.0.\nUntil then, build it with [Node.js](https://nodejs.org) 22.18 or later. In the folder of your project:\n\n\`\`\`sh\n${BUILT}\n`, `\`\`\`sh\n${BY_NAME}\n`],
    ['The repository goes into a folder beside your project.\nKeep the line with `install-links`: it makes npm copy the package, and a link would bring a second three.js.\n', ''],
  ],
  'docs/pt/install.md': [
    [`O pacote chega ao npm com a versão 0.1.0.\nAté lá, monte o pacote com o [Node.js](https://nodejs.org) 22.18 ou mais novo. Na pasta do seu projeto:\n\n\`\`\`sh\n${BUILT}\n`, `\`\`\`sh\n${BY_NAME}\n`],
    ['O repositório vai para uma pasta ao lado do seu projeto.\nMantenha a linha com `install-links`: com ela o npm copia o pacote, e um atalho traria um segundo three.js.\n', ''],
  ],
  'docs/guide/start.md': [
    ['You need [Node.js](https://nodejs.org) 22.18 or later', 'You need [Node.js](https://nodejs.org) 22.12 or later'],
    [`\n${BUILT}\n`, `\n${BY_NAME}\n`],
    ['The package comes to npm with version 0.1.0.\nUntil then, these commands put the repository beside `people` and build the package there.\n\n', ''],
  ],
  'docs/guide/pt/start.md': [
    ['Você precisa do [Node.js](https://nodejs.org) 22.18 ou mais novo', 'Você precisa do [Node.js](https://nodejs.org) 22.12 ou mais novo'],
    [`\n${BUILT}\n`, `\n${BY_NAME}\n`],
    ['O pacote chega ao npm com a versão 0.1.0.\nAté lá, estes comandos põem o repositório ao lado de `people` e montam o pacote ali.\n\n', ''],
  ],
  'examples/README.md': [
    [`Each folder is a small project of its own. This starts the first one, with Node.js 22.18 or later:\n\n\`\`\`sh\n${example('vite', 'npm run dev', false)}\n`, `Each folder is a small project of its own. This starts the first one:\n\n\`\`\`sh\n${example('vite', 'npm run dev', true)}\n`],
    ['They use the package that `npm run library` builds in the repository. It comes to npm with version 0.1.0.', 'They install the latest version of the library from npm, so you can also copy one out of the repository.'],
  ],
}
/** The text of a page for before or after. It throws where the page says something else. */
export function worded(page: string, text: string, onNpm = ON_NPM): string {
  for (const [before, after] of PAGES[page]) {
    if (onNpm) text = text.replace(before, () => after)
    if (!text.includes(onNpm ? after : before)) throw new Error(`${page} no longer says this. Mend it, or tools/library/install.ts:\n\n${onNpm ? after : before}`)
  }
  return text
}
export const pages = Object.keys(PAGES)
export const examples = readdirSync(join(root, 'examples'), { withFileTypes: true }).filter((f) => f.isDirectory() && existsSync(join(root, 'examples', f.name, 'package.json'))).map((f) => f.name)
/** What an example depends on, and the .npmrc it needs for that. */
export const wants = (onNpm = ON_NPM) => (onNpm ? { from: 'latest', npmrc: null } : { from: 'file:../../dist-lib', npmrc: '# npm copies the package; a link would find a second three.js in the repository\ninstall-links=true\n' })

if (import.meta.main) {
  for (const page of pages) writeFileSync(join(root, page), worded(page, readFileSync(join(root, page), 'utf8')))
  const { from, npmrc } = wants()
  for (const name of examples) {
    const dir = join(root, 'examples', name), file = join(dir, 'package.json')
    writeFileSync(file, readFileSync(file, 'utf8').replace(/("humanbuilder3d": )"[^"]*"/, `$1"${from}"`))
    if (npmrc) writeFileSync(join(dir, '.npmrc'), npmrc)
    else rmSync(join(dir, '.npmrc'), { force: true })
  }
}
