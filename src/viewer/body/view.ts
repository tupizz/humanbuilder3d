/** The body tab: a person walking or holding a pose, shaped by touch. */
import { grounded, POSES } from '../../body/poses.ts'
import type { Person } from '../../person/person.ts'
import type { Measures } from '../../person/targets.ts'
import { shared } from '../../motion/files.ts'
import type { Command } from '../../motion/mover.ts'
import { SPEED_RANGE } from '../../motion/walk.ts'
import { floorMarks } from '../../render/bodyMesh.ts'
import { choices, slider } from '../shell/controls.ts'
import { meter } from '../shell/meter.ts'
import { locale, say } from '../shell/language.ts'
import type { View } from '../shell/view.ts'
import { dye } from '../../render/dye.ts'
import { wholeBuilder } from '../person/builder.ts'
import { figure, replace, type Figure } from '../person/figure.ts'
import { createPace, type Pace } from '../person/pace.ts'
import { createPresence } from '../person/presence.ts'
import { anotherPerson, bodyControls } from './controls.ts'

const SHOWN = [{ id: 'walk', label: 'Andar' }, { id: 'stand', label: 'Em pé' }, { id: 'armsHigh', label: 'Braços no alto' }, { id: 'squat', label: 'Agachar' }]

export const view: View = {
  mount({ stage, store, panel, arrived }) {
    const query = new URLSearchParams(location.search)
    let speed = Number(query.get('v') ?? 1.26), pose = query.get('pose') ?? 'walk'
    let shown: { figure: Figure; pace: Pace; measures: Measures; person: Person } | undefined
    /** walks or stands like everybody; the other poses are held still */
    const moves = () => pose === 'walk' || pose === 'stand'
    const order = (): Command => (pose === 'walk' ? { action: 'walk', speed } : { action: 'stop' })

    // from the soles to the crown, or to the hands, clear of the tabs above
    const view = (p: Person): [number, number] => {
      const top = p.height * (pose.startsWith('arms') ? 1.26 : 1)
      return [top * 0.545, top * 1.2]
    }
    choices(panel, SHOWN, pose, (id) => {
      pose = id
      if (moves()) shown?.pace.command(order())
      if (shown) stage.follow(...view(shown.person))
    })
    const controls = bodyControls(panel, store)
    slider(panel, { label: 'Velocidade', min: SPEED_RANGE[0], max: SPEED_RANGE[1], step: 0.05, value: speed, show: (v) => `${(v * 3.6).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km/h`, input: (v) => { speed = v; if (pose === 'walk') shown?.pace.command(order()) } })
    anotherPerson(panel, store)

    const costs = meter({ person: 'pessoa', folds: 'dobras', move: 'movimento' })
    const info = ((window as unknown as { STATS: Record<string, number> }).STATS = {} as Record<string, number>)
    const presence = createPresence()
    // asked for now, so that they come while the first body is made
    shared().bring('walk').catch(() => {})
    const failed = (why: string) => panel.replaceChildren(`${say('O movimento não carregou')} (${why}).`)
    const build = wholeBuilder({
      ready(built, changeMs, stood) {
        const { person, whole: { measures }, buildMs } = built, old = shown, again = !stood, next = stood ?? figure(built, shown?.figure.handOver())
        replace(stage.scene, shown?.figure, next)
        const pace = again && old ? old.pace : createPace(measures, person, order(), failed)
        if (again) pace.again(measures, person)
        // the camera stays where it was turned to and follows only the size of a new person
        const [y, height] = view(person)
        if (shown) stage.follow(y, height)
        else stage.look([0, y, 0], height, Number(query.get('az') ?? 55))
        dye(next.object, person.seed, store.clothes)
        presence.meet(person, built.whole, next)
        shown = { figure: next, pace, measures, person }
        costs?.add('person', changeMs)
        info.buildMs = Math.round(buildMs)
        info.changeMs = Math.round(changeMs)
        arrived()
        Object.assign(window, { PERSON: true })
      },
      near(near, person, grey, changeMs) {
        if (!shown) return
        shown.figure.reshape(near, grey)
        shown.pace.reshape(near.shape.measures)
        stage.follow(...view(person))
        presence.meet(person, near.shape, shown.figure)
        shown = { ...shown, measures: near.shape.measures, person }
        info.nearMs = Math.round(changeMs)
      },
      lids: (lids) => shown?.figure.learn(lids),
      moves: (moves) => shown?.figure.wear(moves),
      failed: (why) => panel.replaceChildren(`${say('A pessoa não carregou')} (${why}).`),
    })

    const marks = floorMarks()
    stage.scene.add(marks.object)
    const stop = stage.onFrame((time, delta) => {
      if (!shown) return
      const { pace, measures } = shown, before = performance.now(), held = !moves() && grounded(measures, POSES[pose])
      let now = held
      if (!now) {
        // ?t= shows one moment, reached in the same steps every time
        let frame = pace.advance(query.has('t') ? 0 : Math.min(delta, 0.05))
        if (query.has('t') && pace.ready) while (pace.mover.time < time) frame = pace.advance(1 / 60)
        const { pose: { rotations, translation: [x, y, z] }, com } = frame
        now = { rotations, translation: [x - com[0], y + pace.lift, z - com[2]] }
        marks.move(com[2] - pace.slide)
      }
      const moved = performance.now()
      presence.show(now, delta, { viewer: stage.camera.position.toArray() })
      costs?.add('folds', performance.now() - moved)
      costs?.add('move', moved - before)
      Object.assign(info, { frameMs: stage.stats.frameMs, drawCalls: stage.stats.drawCalls, triangles: stage.stats.triangles })
    })

    const ask = (p: Person) => build.ask(controls.show(p), store.clothes?.pieces)
    const unsubscribe = store.subscribe(ask)
    ask(store.get())

    return () => {
      stop()
      unsubscribe()
      build.stop(shown?.figure)
      costs?.remove()
      stage.scene.remove(marks.object)
      panel.replaceChildren()
    }
  },
}
