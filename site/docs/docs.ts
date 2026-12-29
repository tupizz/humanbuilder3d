/** What a reading page does: copies code, searches, changes between light and dark, and shows where the reader is. */
import '../copy.ts'
import { escape } from '../paint.ts'

const root = document.documentElement
for (const button of document.querySelectorAll('.theme')) button.addEventListener('click', () => {
  const dark = getComputedStyle(root).colorScheme === 'dark', next = dark ? 'light' : 'dark'
  root.dataset.theme = next
  try { localStorage.setItem('theme', next) } catch { /* not remembered, still changed */ }
})

// on a desk the list of pages is always open
const pages = document.querySelector<HTMLDetailsElement>('.pages')!, wide = matchMedia('(min-width: 960px)'), fold = () => (pages.open = wide.matches)
wide.addEventListener('change', fold)
fold()
document.querySelector('.pages [aria-current]')?.scrollIntoView({ block: 'nearest' })

const marks = new Map([...document.querySelectorAll<HTMLAnchorElement>('.parts a')].map((a) => [decodeURIComponent(a.hash.slice(1)), a])), heads = [...document.querySelectorAll<HTMLElement>('article :is(h2, h3)')].filter((h) => marks.has(h.id))
if (heads.length) {
  const mark = () => {
    const now = heads.findLast((h) => h.getBoundingClientRect().top < 120) ?? heads[0]
    for (const [id, a] of marks) a.classList.toggle('now', id === now.id)
  }
  new IntersectionObserver(mark, { rootMargin: '-100px 0px -60% 0px' }).observe(heads[0])
  addEventListener('scroll', mark, { passive: true })
  mark()
}

interface Found { to: string; page: string; part: string; body: string }
const field = document.querySelector<HTMLInputElement>('#search')!, found = document.querySelector<HTMLElement>('#found')!
let index: Promise<Found[]> | undefined, at = 0
const load = (): Promise<Found[]> => (index ??= fetch(root.lang === 'pt-BR' ? '/pt/docs/search.json' : '/docs/search.json').then((r) => {
  if (!r.ok) throw new Error(`The index of the search did not come (${r.status}).`)
  return r.json() as Promise<Found[]>
}).catch((why) => {
  // the next key asks again
  index = undefined
  throw why
}))
const simple = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

function rank({ page, part, body }: Found, words: string[]): number {
  const name = simple(part || page), over = simple(page), text = simple(body)
  let sum = 0
  for (const w of words) {
    const score = name === w ? 12 : name.startsWith(w) ? 9 : name.includes(w) ? 7 : over.includes(w) ? 3 : text.includes(w) ? 1 : 0
    if (!score) return 0
    sum += score
  }
  return sum
}
function excerpt(body: string, words: string[]): string {
  const from = Math.max(0, Math.min(...words.map((w) => { const i = simple(body).indexOf(w); return i < 0 ? 1e9 : i })) - 30), piece = (from < 1e8 ? body.slice(from) : body).slice(0, 110)
  // every second part is a word that was looked for
  return piece.split(new RegExp(`(${words.map((w) => w.replace(/[^\p{L}\p{N}]/gu, '\\$&')).join('|')})`, 'gi')).map((part, i) => (i % 2 ? `<mark>${escape(part)}</mark>` : escape(part))).join('')
}
const choose = (next: number) => {
  const all = [...found.querySelectorAll<HTMLElement>('[role=option]')]
  if (!all.length) return
  at = (next + all.length) % all.length
  all.forEach((o, i) => o.setAttribute('aria-selected', String(i === at)))
  field.setAttribute('aria-activedescendant', all[at].id)
  all[at].scrollIntoView({ block: 'nearest' })
}
const close = () => {
  found.hidden = true
  field.setAttribute('aria-expanded', 'false')
  field.removeAttribute('aria-activedescendant')
}
async function search(): Promise<void> {
  const words = simple(field.value).split(/\s+/).filter(Boolean)
  if (!words.length) return close()
  const asked = field.value, all = await load().catch((why) => void console.error(why))
  if (!all || asked !== field.value) return
  const best = all.map((f) => ({ f, score: rank(f, words) })).filter((r) => r.score).sort((a, b) => b.score - a.score).slice(0, 12)
  found.innerHTML = best.length ? best.map(({ f }, i) => `<li role="option" id="found-${i}" aria-selected="false"><a href="${f.to}" tabindex="-1">${escape(f.part || f.page)}<small>${f.part ? `${escape(f.page)} - ` : ''}${excerpt(f.body, words)}</small></a></li>`).join('') : `<li class="none">${field.dataset.nothing}</li>`
  found.hidden = false
  field.setAttribute('aria-expanded', 'true')
  choose(0)
}
field.addEventListener('focus', () => void load().catch(() => {}), { once: true })
field.addEventListener('input', search)
field.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') e.preventDefault(), choose(at + (e.key === 'ArrowDown' ? 1 : -1))
  else if (e.key === 'Enter') found.querySelector<HTMLAnchorElement>('[aria-selected=true] a')?.click(), close()
  else if (e.key === 'Escape') field.value = '', close()
})
document.addEventListener('click', (e) => (e.target as Element).closest('.find') && !(e.target as Element).closest('#found a') || close())
document.addEventListener('keydown', (e) => {
  if (((e.key === 'k' && (e.metaKey || e.ctrlKey)) || e.key === '/') && !(e.target as Element).matches('input, textarea')) e.preventDefault(), field.focus()
})
