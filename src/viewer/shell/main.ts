import { call, standOn } from '../person/bench.ts'
import { expect } from '../person/builder.ts'
import { createStage, stageOptionsFromUrl } from '../../render/stage.ts'
import { choices } from './controls.ts'
import { view as person } from '../person/view.ts'
import { createCurtain } from './curtain.ts'
import { introduce, languageButton, say } from './language.ts'
import './style.css'
import { createStore } from './store.ts'
import { begin, fail } from './ready.ts'
import type { View } from './view.ts'

/** The tabs, in order. `id` is the folder of the view. */
const TABS = [{ id: 'person', label: 'Pessoa' }, { id: 'body', label: 'Corpo' }, { id: 'face', label: 'Rosto' }, { id: 'move', label: 'Movimento' }, { id: 'life', label: 'Vida' }]
const files = import.meta.glob<View>(['../*/view.ts', '!./view.ts'], { import: 'view' })
// the first tab comes with the page, the others after its person, or at a tap
const load = (id: string): Promise<View> => (id === 'person' ? Promise.resolve(person) : files[`../${id}/view.ts`]())
const wanted = new URLSearchParams(location.search).get('view'), opens = TABS.find((tab) => tab.id === wanted) ?? TABS[0]
void load(opens.id).catch(() => {})

const canvas = document.querySelector('canvas')!
const panel = document.querySelector<HTMLElement>('#panel')!
const sheet = document.querySelector<HTMLElement>('#sheet')!
const tabs = document.querySelector<HTMLElement>('#tabs')!
/** The one in the address. A mistake there is said in place of the person, before anything is made. */
const open = () => {
  try {
    return createStore()
  } catch (why) {
    fail(why as Error)
    throw why
  }
}
const store = open()
const stage = await createStage(canvas, stageOptionsFromUrl(location.search)).catch((why: Error) => {
  fail(why)
  throw why
})
let stands!: () => void, seen!: () => void
const made = new Promise<void>((yes) => (stands = yes)), first = new Promise<void>((yes) => (seen = yes))
const curtain = createCurtain(stage, seen)
introduce(store.name)
standOn(stage)
expect(() => store.next(2))
// before the views listen, so that their next look sets the camera for the new person
let { seed } = store.get()
store.subscribe((next) => {
  if (next.seed !== seed) stage.reframe()
  introduce(store.name)
  seed = next.seed
})

let close = false
/** How far down the tabs reach, and with a head that fills the picture also the buttons under them that would lie on it. */
const above = () => {
  const line = tabs.offsetTop + tabs.offsetHeight, { offsetWidth: width, offsetHeight: height, children } = tabs.parentElement!
  if (!close) return line
  // a head with its hair is no wider than what is free is high
  const half = (height - sheet.offsetHeight - line) / 2, over = ([...children] as HTMLElement[]).filter((e) => e.matches('button, a') && e.offsetLeft < width / 2 + half && e.offsetLeft + e.offsetWidth > width / 2 - half)
  return Math.max(line, ...over.map((e) => e.offsetTop + e.offsetHeight))
}
// people stand in the middle of what the tabs and the sheet leave free
const cover = () => stage.cover(sheet.offsetHeight, above())
new ResizeObserver(cover).observe(sheet)

let unmount: (() => void) | undefined, current = '', mounted = opens.id
const show = async (id: string) => {
  current = id
  // whoever is there stays, alive, until the next ones are ready to take the place
  const next = await load(id).catch(() => undefined)
  if (current !== id) return
  if (!next) {
    if (!unmount) fail(new Error(say('A página não carregou inteira.')))
    return bar((current = mounted))
  }
  if (unmount && next.people) await Promise.allSettled(next.people().map((person) => call(person)))
  if (current !== id) return
  if (unmount) curtain.hold()
  unmount?.()
  panel.replaceChildren()
  stage.reframe()
  mounted = id
  close = !!next.close
  unmount = next.mount({ stage, store, panel, arrived: () => (stands(), curtain.lift()) })
  cover()
}
const bar = (id: string) => {
  tabs.replaceChildren()
  choices(tabs, TABS, id, show)
}
const draw = (id: string) => {
  bar(id)
  void show(id)
}
languageButton(document.querySelector<HTMLElement>('#language')!, () => draw(current))
draw(opens.id)
const all = first.then(() => Promise.allSettled(TABS.map(({ id }) => load(id))))
begin({ made, first, others: all.then((views) => [...store.next(2), ...views.flatMap((v) => (v.status === 'fulfilled' ? v.value.people?.() ?? [] : []))]) })
