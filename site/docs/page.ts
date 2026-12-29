/** The page around a documentation text: the list of pages, the search, the parts of this page and what comes next. */
import { shell, themeButton, type Lang } from '../layout.ts'
import { addressOf, docs, DOCS, type Doc } from '../pages.ts'
import { escape } from '../paint.ts'
import { render } from '../markdown.ts'

const WORDS = { en: { search: 'Search', pages: 'Pages', here: 'On this page', md: 'This page as Markdown', next: 'Next', nothing: 'Nothing found' }, pt: { search: 'Buscar', pages: 'Páginas', here: 'Nesta página', md: 'Esta página em Markdown', next: 'Próxima', nothing: 'Nada encontrado' } }

export function docPage(doc: Doc, lang: Lang): string {
  const w = WORDS[lang], page = render(lang === 'pt' ? doc.pt!.file : doc.file, lang), here = addressOf(doc, lang), next = docs[docs.indexOf(doc) + 1]
  const nameOf = (d: Doc) => (lang === 'pt' && d.pt ? d.pt.name : d.name), foreign = (d: Doc) => (lang === 'pt' && !d.pt ? ' lang="en" hreflang="en"' : '')
  const list = DOCS.map((g) => `<p>${lang === 'pt' ? g.pt : g.group}</p><ul>${g.pages.map((d) => `<li><a href="${addressOf(d, lang)}"${d === doc ? ' aria-current="page"' : ''}${foreign(d)}>${nameOf(d)}</a></li>`).join('')}</ul>`).join('')
  const parts = page.parts.filter((p) => p.depth === 2 || (p.depth === 3 && page.parts.length < 24))
  return shell({
    lang, kind: 'docs', here: 'docs', themes: true,
    title: `${page.title.replace(/&#39;/g, "'")} - humanbuilder3d`, about: page.about,
    other: doc.pt ? addressOf(doc, lang === 'en' ? 'pt' : 'en') : undefined,
    head: `<link vite-ignore rel="alternate" type="text/markdown" href="${here}.md" /><link rel="stylesheet" href="/site/docs/docs.css" /><script type="module" src="/site/docs/docs.ts"></script>`,
    body: `
    <div class="frame">
      <aside class="side">
        <div class="find" role="search">
          <input id="search" type="search" placeholder="${w.search}" aria-label="${w.search}" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="found" data-nothing="${w.nothing}" />
          <ul id="found" role="listbox" aria-label="${w.search}" hidden></ul>
          ${themeButton(lang)}
        </div>
        <details class="pages"><summary>${escape(nameOf(doc))}</summary><nav aria-label="${w.pages}">${list}</nav></details>
      </aside>
      <main id="main">
        <article>${page.html}</article>
        <p class="after">${next ? `<a href="${addressOf(next, lang)}"${foreign(next)}>${w.next}: ${nameOf(next)}</a>` : '<span></span>'}<a href="${here}.md">${w.md}</a></p>
      </main>
      ${parts.length > 1 ? `<nav class="parts" aria-label="${w.here}"><p>${w.here}</p><ul>${parts.map((p) => `<li${p.depth === 3 ? ' class="deep"' : ''}><a href="#${p.id}">${p.text}</a></li>`).join('')}</ul></nav>` : ''}
    </div>`,
  })
}

/** What the search looks through. It is fetched when somebody first goes to the field. */
export const searchIndex = (lang: Lang) => docs.flatMap((d) => {
  const own = lang === 'pt' && d.pt ? 'pt' : 'en', page = render(own === 'pt' ? d.pt!.file : d.file, own)
  return page.words.map((p, i) => ({ to: addressOf(d, lang) + (i ? `#${p.id}` : ''), page: own === 'pt' ? d.pt!.name : d.name, part: i ? p.text : '', body: p.body }))
})
