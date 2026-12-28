import type { Stage } from '../../render/stage.ts'
import type { Person } from '../../person/person.ts'
import type { PersonStore } from './store.ts'

/** A tab of the page. Put `export const view: View` in src/viewer/<name>/view.ts and it appears. */
export interface View {
  id: string
  label: string
  order: number
  /** who stands there when it is opened, if not the person of the page */
  people?(): Person[]
  /** builds the scene objects and controls; returns the function that removes them */
  mount(context: { stage: Stage; store: PersonStore; panel: HTMLElement; /** call it when people come to stand on the stage */ arrived(): void }): () => void
}
