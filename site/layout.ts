/** The frame that every page of the site shares: head, bar on top, foot. */
import { escape } from './paint.ts'
import { REPO } from './address.ts'

export type Lang = 'en' | 'pt'
export const LANGS = { en: { tag: 'en', locale: 'en_US' }, pt: { tag: 'pt-BR', locale: 'pt_BR' } } as const

const WORDS = {
  en: { skip: 'Skip to the content', docs: 'Docs', examples: 'Examples', other: 'Português', short: 'PT', licenses: 'Licenses', md: 'For agents', theme: 'Light or dark' },
  pt: { skip: 'Ir para o conteúdo', docs: 'Docs', examples: 'Exemplos', other: 'English', short: 'EN', licenses: 'Licenças', md: 'Para agentes', theme: 'Claro ou escuro' },
}

export interface Shell {
  lang: Lang
  title: string
  about: string
  /** the same page in the other language; without one, the button goes to the start in that language */
  other?: string
  here?: 'demo' | 'docs' | 'examples'
  /** extra lines of the head: styles, scripts, the Markdown of this page */
  head?: string
  kind: string
  body: string
  /** a page with light and dark has the button that changes them */
  themes?: boolean
  /** what the browser paints around the page, where it is not the ground of the site */
  color?: string
}

const home = (lang: Lang) => (lang === 'pt' ? '/pt' : '/')

/** Set before the first paint, so that a page never turns from light to dark in front of the reader. */
const THEME = `<script>{let t;try{t=localStorage.getItem('theme')}catch{}if(t)document.documentElement.dataset.theme=t}</script>`

/** On a phone the bar has no room for it, so a page with themes puts another one where there is. */
export const themeButton = (lang: Lang) => `<button class="theme" type="button" aria-label="${WORDS[lang].theme}"><svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M10 3a7 7 0 0 1 0 14z" fill="currentColor"/></svg></button>`

export function shell({ lang, title, about, other, here, head = '', kind, body, themes, color = '#2b2826' }: Shell): string {
  const w = WORDS[lang], at = (name: Shell['here']) => (here === name ? ' aria-current="page"' : '')
  return `<!doctype html>
<html lang="${LANGS[lang].tag}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="robots" content="noindex" />
    <title>${escape(title)}</title>
    <meta name="description" content="${escape(about)}" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escape(title)}" />
    <meta property="og:description" content="${escape(about)}" />
    <meta property="og:locale" content="${LANGS[lang].locale}" />
    <meta property="og:image" content="/src/viewer/shell/share.jpg" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="theme-color" content="${color}" />
    <link rel="icon" href="data:," />
    ${other ? `<link vite-ignore rel="alternate" hreflang="${LANGS[lang === 'en' ? 'pt' : 'en'].tag}" href="${other}" />` : ''}
    ${themes ? THEME : ''}
    <link rel="stylesheet" href="/site/site.css" />
    ${head}
  </head>
  <body class="${kind}">
    <a class="skip" href="#main">${w.skip}</a>
    <header class="bar">
      <a class="name" href="${home(lang)}">humanbuilder3d</a>
      <nav>
        ${kind === 'home' ? '' : `<a href="/demo?lang=${lang}"${at('demo')}>Demo</a>`}
        <a href="${lang === 'pt' ? '/pt/docs' : '/docs'}"${at('docs')}>${w.docs}</a>
        <a href="/examples"${at('examples')}>${w.examples}</a>
        <a class="tongue" href="${other ?? home(lang === 'en' ? 'pt' : 'en')}" hreflang="${LANGS[lang === 'en' ? 'pt' : 'en'].tag}" lang="${LANGS[lang === 'en' ? 'pt' : 'en'].tag}" aria-label="${w.other}">${w.short}</a>
        ${themes ? themeButton(lang) : ''}
      </nav>
    </header>
${body}
    <footer class="foot">
      <a href="${REPO}">GitHub</a>
      <a href="/licenses">${w.licenses}</a>
      <a href="/llms.txt">${w.md}</a>
    </footer>
  </body>
</html>
`
}

/** Characters of a line that leave room for the button beside it. */
const BESIDE = 58
/** A box of code with its button. The button is there only with a script that can copy. */
export const box = (painted: string, copy: string, attrs = '') => `<div class="code${painted.replace(/<[^>]*>/g, '').replace(/&\w+;/g, '.').split('\n').some((line) => line.length > BESIDE) ? ' long' : ''}"${attrs}><pre tabindex="0"><code>${painted}</code></pre><button class="copy" type="button">${copy}</button></div>`
