/** The page owns routing, language and history. The embedded builder has none of those side effects. */
import './home/making.css'
import { createMaking } from './home/making.ts'
import { createCharacter, fromLink, toLink, type Character } from '../src/index.ts'
import { habitsIn } from '../src/character/link.ts'
import { shownAt } from '../src/viewer/shell/store.ts'
import { introduce, languageButton, locale } from '../src/viewer/shell/language.ts'
import { createBuilder, type Part } from '../src/builder/index.ts'

const query = new URLSearchParams(location.search)
const view = query.get('view'), action = query.get('do')
const tools = document.querySelector<HTMLTemplateElement>('#tools')!
const special = query.get('studio') === '1' || query.has('t') || query.get('ui') === '0' || query.has('measure') || query.has('prova') || query.has('pose')
  || view === 'life' || action === 'up' || action === 'down' || query.has('focus') || query.has('az') || query.has('clay')

function character(): Character {
  if (query.has('character')) return { ...fromLink(location.search), ...habitsIn(query) }
  const { person, mood, move } = shownAt(location.search)
  return createCharacter({ person, mood, move: move ?? (view === 'move' && !action ? { name: 'walk' } : undefined) })
}

let first: Character | undefined, invalid: unknown
if (!special) {
  try { first = character() } catch (why) { invalid = why }
}
// Old addresses could describe a person outside the character format. Keep drawing those exactly as they were.
if (special || (invalid && !query.has('character'))) {
  document.body.replaceChildren(tools.content)
  if (!view) { query.set('view', 'person'); history.replaceState(null, '', '?' + query) }
  await Promise.all([import('./demo-tools.ts'), import('../src/viewer/shell/main.ts')])
} else {
  // Only this first, full-length portrait belongs to the drawing prepared by the site.
  const portrait = [...query.keys()].every((key) => key === 'lang' || key === 'gl' || (key === 'view' && view === 'person'))
  const loading = tools.content.querySelector<HTMLElement>('#making')!
  tools.remove()
  const home = document.querySelector('nav a') as HTMLAnchorElement
  const scenes = document.querySelector<HTMLAnchorElement>('.scenes')!
  const failed = loading.querySelector<HTMLElement>('.failed')!
  const said = loading.querySelector<HTMLElement>('.said')!
  if (portrait) loading.querySelectorAll('.none').forEach((node) => node.classList.remove('none'))
  const address = (character: Character) => {
    const url = new URLSearchParams(toLink(character)), here = new URLSearchParams(location.search)
    for (const key of ['lang', 'gl', 'view']) if (here.has(key)) url.set(key, here.get(key)!)
    return url
  }
  let timer = 0, last = -Infinity
  const changed = (next: Character) => {
    introduce(next.name)
    clearTimeout(timer)
    // Limit address updates while the user drags a slider.
    const keep = () => {
      history.replaceState(null, '', '?' + address(next))
      last = performance.now()
    }
    if (performance.now() - last > 120) keep()
    else timer = window.setTimeout(keep, 120)
  }
  // A tap can come before the address catches up with the last slider change.
  const toScenes = () => {
    const url = address(builder.character)
    url.set('view', 'life')
    scenes.href = '/demo?' + url
  }
  scenes.addEventListener('pointerdown', toScenes)
  scenes.addEventListener('click', toScenes)
  const translate = () => {
    const pt = locale() === 'pt-BR'
    builder.language = pt ? 'pt' : 'en'
    home.href = pt ? '/pt' : '/'
    toScenes()
    scenes.textContent = pt ? 'Cenas' : 'Scenes'
    document.querySelector('.terms')!.textContent = pt ? 'Licenças' : 'Licenses'
    said.dataset.making = pt ? 'Fazendo uma pessoa' : 'Making a person'
    said.dataset.ready = pt ? 'A pessoa está pronta' : 'The person is ready'
    if (loading.classList.contains('making')) said.textContent = said.dataset.making
    failed.querySelector('span')!.textContent = pt ? 'A pessoa 3D não carregou.' : 'The 3D person did not load.'
    failed.querySelector('button')!.textContent = pt ? 'Tentar de novo' : 'Try again'
    const close = document.querySelector('body > [role=alert] button')
    if (close) close.textContent = pt ? 'Fechar' : 'Close'
  }
  languageButton(document.querySelector('nav button')!, translate)
  introduce(first?.name)
  const builder = createBuilder(document.querySelector('main')!, {
    character: first, language: locale() === 'pt-BR' ? 'pt' : 'en', initialPart: view as Part, forceWebGL: query.get('gl') === '1',
    loading, onChange: changed,
    onLoadError: () => void fail(),
    onProgress: ({ share }) => making.progress({ part: 'all', share }),
    async onReady(studio) {
      if (!failed.hidden) return
      clearTimeout(finish)
      Object.assign(window, { PERSONVIEW: { stage: studio }, PERSON: true })
      if (loading.isConnected) {
        await making.done()
        loading.classList.remove('making')
        await Promise.all(loading.querySelector('.bones')!.getAnimations().map((a) => a.finished.catch(() => {})))
        if (!loading.isConnected) return
        loading.addEventListener('transitionend', ({ target }) => { if (target === loading) loading.remove() })
        loading.classList.add('over')
        making.ended(true)
      }
      Object.assign(window, { SHOWN: performance.now() })
      if (loading.isConnected) await new Promise((done) => setTimeout(done, 350))
    },
  })
  const making = createMaking(loading)
  const finish = portrait ? setTimeout(() => void making.done(), 12_000) : undefined
  void making.patience().catch((why: Error) => fail(why.message))
  async function fail(reason = '') {
    if (!failed.hidden || !loading.isConnected || loading.classList.contains('over')) return
    clearTimeout(finish)
    await making.done()
    loading.classList.remove('making')
    making.ended(false)
    failed.querySelector('.why')!.textContent = reason
    failed.querySelector('button')!.onclick = () => location.reload()
    failed.hidden = false
  }
  translate()
  if (invalid) {
    const alert = document.createElement('div')
    alert.setAttribute('role', 'alert')
    alert.textContent = invalid instanceof Error ? invalid.message : String(invalid)
    const close = document.createElement('button')
    close.textContent = locale() === 'pt-BR' ? 'Fechar' : 'Close'
    close.onclick = () => alert.remove()
    alert.append(close)
    document.querySelector('nav')!.after(alert)
  }
}
