/** The person tab: a whole person who stands, walks and can be turned. */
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

const ACTIONS: { id: string; label: string; command: Command }[] = [
  { id: 'stop', label: 'Em pé', command: { action: 'stop' } },
  { id: 'walk', label: 'Andar', command: { action: 'walk' } },
]

export const view: View = {
  id: 'person',
  label: 'Pessoa',
  order: 0,
  mount({ stage, store, panel }) {
    // For pictures: ?focus=head|neck, ?az=, ?do=walk, ?ui=0.
    const query = new URLSearchParams(location.search), focus = query.get('focus')
    const first = ACTIONS.find((a) => a.id === query.get('do')) ?? ACTIONS[0]
    const sheet = document.querySelector<HTMLElement>('#sheet')!, nearest = stage.controls.minDistance
    sheet.hidden = query.get('ui') === '0'
    stage.controls.minDistance = 0.3

    /** The picture of the first person goes once the graphics card has finished that person below it: a slow one is seconds behind the frames it is sent. */
    const uncover = () => {
      const poster = document.querySelector('#poster'), { device, gl } = stage.renderer.backend as unknown as { device?: GPUDevice; gl?: WebGL2RenderingContext }
      if (!poster) return
      let frames = 0
      const stop = stage.onFrame(() => {
        if (++frames < 3) return
        stop()
        if (device) return void device.queue.onSubmittedWorkDone().then(() => poster.classList.add('gone'))
        gl!.readPixels(0, 0, 1, 1, gl!.RGBA, gl!.UNSIGNED_BYTE, new Uint8Array(4))
        poster.classList.add('gone')
      })
    }
    const actor = createActor({
      stage, command: first.command,
      enter({ person, middle, before }) {
        const [y, tall] = { head: [middle.y - 0.02, 0.4], neck: [middle.y - 0.1, 0.5] }[focus ?? ''] ?? [person.height * 0.535, person.height * 1.24]
        if (before?.seed !== person.seed) stage.look(focus ? [middle.x, y, middle.z] : [0, y, 0], tall, Number(query.get('az') ?? 35))
        else if (before.height !== person.height) stage.follow(y, tall)
        if (!before) uncover()
        Object.assign(window, { PERSON: true })
      },
      failed: (why) => panel.replaceChildren(`${say('A pessoa não carregou')} (${why}).`),
    })
    Object.assign(window, { PERSONVIEW: Object.assign(actor.report, { stage }) })
    const another = document.createElement('button')
    another.type = 'button'
    another.textContent = say('Outra pessoa')
    another.addEventListener('click', () => store.shuffle())
    choices(panel, ACTIONS, first.id, (id) => actor.command(ACTIONS.find((a) => a.id === id)!.command)).append(another)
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
