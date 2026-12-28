/** Gives the visitor the code of the person they made. The address holds that person whole, so the code is read from there. */
import { fromQuery, toQuery } from '../src/index.ts'
import { program } from './code.ts'
import { copy } from './copy.ts'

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
