import type { Stage } from '../../render/stage.ts'
import type { Person } from '../../person/person.ts'
import type { PersonStore } from './store.ts'

/** A tab of the page: `export const view: View` in src/viewer/<name>/view.ts, and a line in the list of main.ts. */
export interface View {
  /** who stands there when it is opened, if not the person of the page */
  people?(): Person[]
  /** a head fills the picture, and no button may lie on it */
  close?: boolean
  /** builds the scene objects and controls; returns the function that removes them */
  mount(context: { stage: Stage; store: PersonStore; panel: HTMLElement; /** call it when people come to stand on the stage */ arrived(): void }): () => void
}
