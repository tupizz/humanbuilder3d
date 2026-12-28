import { call, standOn } from '../person/bench.ts'
import { expect } from '../person/builder.ts'
import { createStage, stageOptionsFromUrl } from '../../render/stage.ts'
import { choices } from './controls.ts'
import { createCurtain } from './curtain.ts'
import { languageButton } from './language.ts'
import './style.css'
import { createStore } from './store.ts'
import { begin } from './ready.ts'
import type { View } from './view.ts'

// The page shows the tabs where people are complete. An address with ?view= shows the others beside them.
const complete = import.meta.glob<{ view: View }>('../person/view.ts', { eager: true }), rest = import.meta.glob<{ view: View }>(['../*/view.ts', '!../person/view.ts', '!./view.ts'])
const wanted = new URLSearchParams(location.search).get('view'), others = wanted ? await Promise.all(Object.values(rest).map((load) => load())) : []
const views = [...Object.values(complete), ...others].map((m) => m.view).sort((a, b) => a.order - b.order)

const canvas = document.querySelector('canvas')!
const panel = document.querySelector<HTMLElement>('#panel')!
const sheet = document.querySelector<HTMLElement>('#sheet')!
const tabs = document.querySelector<HTMLElement>('#tabs')!
const stage = await createStage(canvas, stageOptionsFromUrl(location.search))
let stands!: () => void, seen!: () => void
const made = new Promise<void>((yes) => (stands = yes)), first = new Promise<void>((yes) => (seen = yes))
const store = createStore(), curtain = createCurtain(stage, seen)
standOn(stage)
expect(() => store.next(2))
// before the views listen, so that their next look sets the camera for the new person
let { seed } = store.get()
store.subscribe((person) => {
  if (person.seed !== seed) stage.reframe()
  seed = person.seed
})

// people stand in the middle of what the tabs and the sheet leave free
const cover = () => stage.cover(sheet.offsetHeight, tabs.childElementCount ? tabs.offsetTop + tabs.offsetHeight : 0)
new ResizeObserver(cover).observe(sheet)

let unmount: (() => void) | undefined, current = ''
const show = async (id: string) => {
  current = id
  const next = views.find((v) => v.id === id)
  // whoever is there stays, alive, until the next ones are ready to take the place
  if (unmount && next?.people) await Promise.allSettled(next.people().map((person) => call(person)))
  if (current !== id) return
  if (unmount) curtain.hold()
  unmount?.()
  panel.replaceChildren()
  stage.reframe()
  unmount = next?.mount({ stage, store, panel, arrived: () => (stands(), curtain.lift()) })
  cover()
}
const opens = views.find((v) => v.id === wanted) ?? views[0]
const draw = (id: string) => {
  tabs.replaceChildren()
  if (views.length > 1) choices(tabs, views, id, show)
  void show(id)
}
languageButton(document.querySelector<HTMLElement>('#language')!, () => draw(current))
if (opens) draw(opens.id)
begin({ made, first, others: [...store.next(2), ...views.flatMap((v) => v.people?.() ?? [])] })
