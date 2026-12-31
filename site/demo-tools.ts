import './home/making.css'
import './demo-tools.css'
/** Covers the demo until nothing in it can stop a picture any more, and gives the visitor the code of the person they made. The address holds that person whole, so the code is read from there. */
import { program, programOf } from './code.ts'
import { copy } from './copy.ts'
import { fromLink, toLink } from '../src/index.ts'
import { createMaking, steady } from './home/making.ts'
import { prepareAll, uncovered } from '../src/viewer/shell/ready.ts'
import { locale } from '../src/viewer/shell/language.ts'
import { shownAt } from '../src/viewer/shell/store.ts'

const take = document.querySelector<HTMLButtonElement>('#take')!, home = document.querySelector<HTMLAnchorElement>('#home')!
// the page says its language only once it is there, and the loading speaks before
document.documentElement.lang = locale() === 'pt-BR' ? 'pt-BR' : 'en'
const portuguese = () => document.documentElement.lang === 'pt-BR'
const toBuilder = () => {
  const query = new URLSearchParams(location.search)
  for (const key of ['view', 'studio', 'do', 't', 'ui', 'measure', 'prova', 'pose', 'focus', 'az', 'clay', 'v', 'turn', 'lado', 'n', 'roupa']) query.delete(key)
  home.href = query.size ? '/demo?' + query : '/demo'
}
home.addEventListener('pointerdown', toBuilder)
home.addEventListener('click', toBuilder)
const name = () => {
  take.textContent = take.dataset.name = portuguese() ? 'Copiar código' : 'Copy code'
  home.textContent = portuguese() ? 'Construtor' : 'Builder'
  toBuilder()
}
new MutationObserver(name).observe(document.documentElement, { attributeFilter: ['lang'] })
name()
// the address follows the person a quarter of a second later
take.addEventListener('click', () => setTimeout(async () => {
  // written again and not repeated: a link comes from anybody, and this goes into somebody's code
  const code = new URLSearchParams(location.search).has('character') ? programOf(toLink(fromLink(location.search))) : program(shownAt(location.search).person)
  if (!(await copy(code, take))) show(code)
}, 260))
/** The code to be taken by hand, where the browser does not let the page copy it. */
function show(code: string): void {
  const dialog = document.createElement('dialog'), text = document.createElement('pre'), close = document.createElement('button')
  dialog.id = 'code'
  text.textContent = code
  text.tabIndex = 0
  close.textContent = portuguese() ? 'Fechar' : 'Close'
  close.onclick = () => dialog.close()
  dialog.onclose = () => dialog.remove()
  dialog.append(text, close)
  document.body.append(dialog)
  dialog.showModal()
  getSelection()!.selectAllChildren(text)
}

const cover = document.querySelector<HTMLElement>('#making')!
if (cover && portuguese()) {
  Object.assign(cover.querySelector<HTMLElement>('.said')!.dataset, { making: 'Fazendo uma pessoa', ready: 'A pessoa está pronta' })
  cover.querySelector('.failed span')!.textContent = 'A pessoa 3D não carregou.'
  cover.querySelector('.failed button')!.textContent = 'Tentar de novo'
}


/** Milliseconds in which the cover goes, as in site/demo.css. */
const FADE = 350
/** Milliseconds that a tap on the tab Life may take before the loading shows. */
const SOON = 250
/** Whoever taps on Life before its three people are ready sees the same loading in front of the one who was there, below the tabs, until the three are drawn. */
function coverLife(): void {
  const stage = document.querySelector<HTMLElement>('#stage')!, tabs = stage.querySelector<HTMLElement>('#tabs')!, panel = document.querySelector<HTMLElement>('#panel')!
  let end = () => {}
  tabs.addEventListener('click', ({ target }) => {
    const button = (target as Element).closest('button')
    if (!button) return
    end()
    if (button.nextElementSibling) return
    let changed = false
    // the picture of the tab before leaves at the moment when somebody new is drawn; a tab that failed has only words, or gives its button back
    const look = () => { if (changed && (!panel.firstElementChild || !stage.querySelector('.held:not(.gone)'))) end() }
    const filled = new MutationObserver(() => { changed = true; look() }), drawn = new MutationObserver((seen) => (seen.some(({ target }) => target === tabs) ? end() : look()))
    filled.observe(panel, { childList: true })
    drawn.observe(stage, { childList: true, subtree: true, attributeFilter: ['class'] })
    const later = setTimeout(() => {
      // picture and lines are those of the first person, and others are coming: only the line that rises goes over the one who is there
      cover.querySelectorAll('.clip, .shade, .bones').forEach((part) => part.classList.add('none'))
      cover.classList.add('making')
      stage.insertBefore(cover, tabs)
      createMaking(cover).progress({ part: 'all', share: 0 })
      void cover.offsetWidth
      cover.classList.remove('over')
    }, SOON)
    end = () => {
      clearTimeout(later)
      filled.disconnect()
      drawn.disconnect()
      cover.classList.add('over')
      end = () => {}
    }
  })
}
// pictures for tools show the page alone
if (new URLSearchParams(location.search).has('t') || new URLSearchParams(location.search).get('ui') === '0') cover?.remove()
else void open()

/** Nothing waits for this: the page that it covers comes after it. */
async function open(): Promise<void> {
  const making = createMaking(cover), failed = cover.querySelector<HTMLElement>('.failed')!
  // whoever waited this long sees the finished picture, not bones
  setTimeout(() => void making.done(), 12_000)
  try {
    making.progress({ part: 'all', share: 0 })
    await Promise.race([prepareAll(({ share }) => making.progress({ part: 'all', share })), making.patience()])
    await steady(making.progress)
    cover.classList.remove('making')
    await making.done()
    // nobody else is seen with the lines of the first person over them
    await Promise.all(cover.querySelector('.bones')!.getAnimations().map((end) => end.finished))
    cover.classList.add('over')
    // the person moves once the picture has gone, so that nobody is seen twice
    setTimeout(uncovered, FADE)
    cover.addEventListener('transitionend', ({ target }) => { if (target === cover && cover.classList.contains('over')) cover.remove() })
    making.ended(true)
    coverLife()
    Object.assign(window, { SHOWN: performance.now() })
  } catch (why) {
    await making.done()
    making.ended(false)
    failed.querySelector('.why')!.textContent = why instanceof Error ? why.message : ''
    failed.hidden = false
    failed.querySelector('button')!.onclick = () => location.reload()
  }
}
