/** Covers the demo until nothing in it can stop a picture any more, and gives the visitor the code of the person they made. The address holds that person whole, so the code is read from there. */
import { fromQuery, toQuery } from '../src/index.ts'
import { program } from './code.ts'
import { copy } from './copy.ts'
import { createMaking, steady } from './home/making.ts'
import { prepareAll } from '../src/viewer/shell/ready.ts'

const take = document.querySelector<HTMLButtonElement>('#take')!, home = document.querySelector<HTMLAnchorElement>('#home')!
const portuguese = () => document.documentElement.lang === 'pt-BR'
const name = () => {
  take.textContent = take.dataset.name = portuguese() ? 'Copiar código' : 'Copy code'
  home.href = portuguese() ? '/pt' : '/'
}
new MutationObserver(name).observe(document.documentElement, { attributeFilter: ['lang'] })
name()
// the address follows the person a quarter of a second later
take.addEventListener('click', () => setTimeout(() => {
  const query = new URLSearchParams(location.search)
  for (const key of ['view', 'lang', 'gl', 'do', 'focus', 't']) query.delete(key)
  void copy(program(fromQuery(toQuery(fromQuery(query.toString(), 7)))), take)
}, 260))

const cover = document.querySelector<HTMLElement>('#making')!
// pictures for tools show the page alone
if (new URLSearchParams(location.search).has('t') || new URLSearchParams(location.search).get('ui') === '0') cover?.remove()
else {
  const making = createMaking(cover), failed = cover.querySelector<HTMLElement>('.failed')!
  // whoever waited this long sees the finished picture, not bones
  setTimeout(() => void making.done(), 12_000)
  try {
    making.progress({ part: 'all', share: 0 })
    await Promise.race([prepareAll(({ share }) => making.progress({ part: 'all', share })), making.patience()])
    await steady(making.progress)
    await making.done()
    cover.classList.add('over')
    cover.addEventListener('transitionend', () => cover.remove())
    Object.assign(window, { SHOWN: performance.now() })
  } catch (why) {
    await making.done()
    failed.hidden = false
    failed.querySelector('.why')!.textContent = why instanceof Error ? why.message : ''
    failed.querySelector('button')!.onclick = () => location.reload()
  }
}
