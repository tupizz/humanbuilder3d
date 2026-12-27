import { createStage, stageOptionsFromUrl } from '../../render/stage.ts'
import { choices } from './controls.ts'
import { languageButton } from './language.ts'
import './style.css'
import { createStore } from './store.ts'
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
const store = createStore()
// before the views listen, so that their next look sets the camera for the new person
let { seed } = store.get()
store.subscribe((person) => {
  if (person.seed !== seed) stage.reframe()
  seed = person.seed
})

// the person stands above the tallest sheet, on every tab
const cover = () => stage.cover(sheet.hidden ? 0 : parseFloat(getComputedStyle(sheet).maxHeight))
addEventListener('resize', cover)

let unmount: (() => void) | undefined, current = ''
const show = (id: string) => {
  current = id
  unmount?.()
  panel.replaceChildren()
  stage.reframe()
  unmount = views.find((v) => v.id === id)?.mount({ stage, store, panel })
  cover()
}
const first = views.find((v) => v.id === wanted) ?? views[0]
const draw = (id: string) => {
  tabs.replaceChildren()
  if (views.length > 1) choices(tabs, views, id, show)
  show(id)
}
languageButton(document.querySelector<HTMLElement>('#language')!, () => draw(current))
if (first) draw(first.id)
