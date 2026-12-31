/** The person tab: a whole person who stands, walks and can be turned. */
import type { CharacterMove } from '../../character/character.ts'
import { hairSpec } from '../../hair/spec.ts'
import type { Command } from '../../motion/mover.ts'
import type { Person } from '../../person/person.ts'
import { bodyControls } from '../body/controls.ts'
import { choices, slider } from '../shell/controls.ts'
import { say } from '../shell/language.ts'
import type { View } from '../shell/view.ts'
import { createActor } from './actor.ts'
import { prepare } from './builder.ts'

prepare()

/** The years turn hair grey and thin; its cut is a choice, and stays. */
const worn = (person: Person) => { const { style, curl } = hairSpec(person); return { ...person.hair, type: curl, ...(style ? { style } : { length: 'bald' }) } }

const ACTIONS = [{ id: 'stop', label: 'Em pé' }, { id: 'walk', label: 'Andar' }]
/** What a character goes on doing, as the engine of movement is told. */
export const orderOf = ({ name, ...how }: CharacterMove): Command => ({ action: name, ...how })

export const view: View = {
  mount({ stage, store, panel, arrived }) {
    // For pictures: ?focus=head|neck, ?az=, ?do=walk, ?ui=0.
    const query = new URLSearchParams(location.search), focus = query.get('focus')
    const { move } = store, first = move?.name ?? 'stop'
    const sheet = document.querySelector<HTMLElement>('#sheet')!, nearest = stage.controls.minDistance
    sheet.hidden = query.get('ui') === '0'
    stage.controls.minDistance = 0.3

    const actor = createActor({
      stage, command: move ? orderOf(move) : { action: 'stop' }, clothes: () => store.clothes,
      enter({ person, middle, before }) {
        const [y, tall] = { head: [middle.y - 0.02, 0.4], neck: [middle.y - 0.1, 0.5] }[focus ?? ''] ?? [person.height * 0.535, person.height * 1.24]
        if (before?.seed !== person.seed) stage.look(focus ? [middle.x, y, middle.z] : [0, y, 0], tall, Number(query.get('az') ?? 35))
        else if (before.height !== person.height) stage.follow(y, tall)
        arrived()
        Object.assign(window, { PERSON: true })
      },
      failed: (why) => panel.replaceChildren(`${say('A pessoa não carregou')} (${why}).`),
    })
    Object.assign(window, { PERSONVIEW: Object.assign(actor.report, { stage, command: actor.command }) })
    const another = document.createElement('button')
    another.type = 'button'
    another.textContent = say('Outra pessoa')
    another.addEventListener('click', () => store.shuffle())
    choices(panel, ACTIONS, first, (id) => {
      const next = id === 'walk' ? ({ name: id } as const) : undefined
      store.does(next)
      actor.command(next ? orderOf(next) : { action: 'stop' })
    }).append(another)
    const controls = bodyControls(panel, store)
    const age = slider(panel, { label: 'Idade', min: 18, max: 90, step: 1, value: store.get().age, show: (v) => `${v} ${say('anos')}`, input: (v) => store.set({ age: v, hair: worn(store.get()) }) })
    const unsubscribe = store.subscribe((p) => {
      age.set(p.age)
      actor.ask(controls.show(p))
    })
    actor.ask(controls.show(store.get()))

    return () => {
      unsubscribe()
      actor.dispose()
      stage.controls.minDistance = nearest
      sheet.hidden = false
      panel.replaceChildren()
    }
  },
}
