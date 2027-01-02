/** The example projects, read from the folders themselves. */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { box, shell } from '../layout.ts'
import { lead, read, root } from '../markdown.ts'
import { EXAMPLES } from '../pages.ts'
import { paint } from '../paint.ts'
import { example } from '../../tools/library/install.ts'

export const MAIN: Record<(typeof EXAMPLES)[number], string[]> = { vite: ['main.ts', 'index.html'], builder: ['main.ts', 'index.html'], 'own-lights': ['main.ts'], 'react-three-fiber': ['main.tsx', 'people.tsx'], next: ['app/scene.tsx', 'app/page.tsx'], html: ['index.html'] }
const NAMES: Record<(typeof EXAMPLES)[number], string> = { vite: 'Vite', builder: 'Character builder', 'own-lights': 'Your own lights', 'react-three-fiber': 'React Three Fiber', next: 'Next.js', html: 'One HTML file' }
/** What is seen in the picture of each. */
const SEEN: Record<(typeof EXAMPLES)[number], string> = {
  vite: 'A woman with long gray hair and a green T-shirt walks across a dark studio.',
  builder: 'The builder: Rosa, with a blond ponytail, beside the sliders for her body.',
  'own-lights': 'A woman in green walks past a man in a red T-shirt, and the sun throws their shadows on a pale floor.',
  'react-three-fiber': 'Two people in the sun on a pale floor: a woman in green, seen from the side, and a man in a red T-shirt.',
  next: 'A woman in a green T-shirt in the middle of a step, before a dark background.',
  html: 'A woman in a green T-shirt takes a step, alone in a dark room.',
}

export function examplesPage(): string {
  const about = Object.fromEntries([...read('examples/README.md').matchAll(/^\| \[([\w-]+)\]\([^)]*\) \| (.*?) \|$/gm)].map((m) => [m[1], m[2].replace(/`([^`]*)`/g, (_, c: string) => `<code>${c.replace(/</g, '&lt;')}</code>`).replace(/\[([^\]]*)\]\(([^)]*)\)/g, (_, text: string, to: string) => `<a href="${lead(to, 'examples/README.md', 'en')}">${text}</a>`)]))
  const one = (name: (typeof EXAMPLES)[number]) => {
    const { scripts } = JSON.parse(read(`examples/${name}/package.json`)) as { scripts: Record<string, string> }, run = scripts.dev ? 'npm run dev' : 'npm start'
    const files = MAIN[name].filter((f) => existsSync(join(root, 'examples', name, f)))
    return `
      <section id="${name}">
        <div class="told">
          <h2><a href="#${name}">${NAMES[name]}</a></h2>
          <p>${about[name]}</p>
          ${box(paint(example(name, run), 'sh'), 'Copy', ' data-kind="sh"')}
          ${existsSync(join(root, `site/media/example-${name}.webp`)) ? `<img src="/site/media/example-${name}.webp" alt="${SEEN[name]}" width="900" height="600" loading="lazy" />` : ''}
        </div>
        <div class="files">${files.map((f) => `<h3>${f}</h3>${box(paint(read(`examples/${name}/${f}`), f.endsWith('html') ? 'html' : 'ts'), 'Copy')}`).join('')}</div>
      </section>`
  }
  return shell({
    lang: 'en', kind: 'examples', here: 'examples', title: 'Examples - humanbuilder3d', about: 'Small projects that put 3D people on a page: Vite, a character builder, your own lights, React Three Fiber, Next.js and one HTML file.',
    head: '<link vite-ignore rel="alternate" type="text/markdown" href="/examples.md" /><link rel="stylesheet" href="/site/examples/examples.css" /><script type="module" src="/site/copy.ts"></script>',
    body: `
    <main id="main">
      <h1>Examples</h1>
      <nav aria-label="Examples">${EXAMPLES.map((e) => `<a href="#${e}">${NAMES[e]}</a>`).join('')}</nav>${EXAMPLES.map(one).join('')}
    </main>`,
  })
}
