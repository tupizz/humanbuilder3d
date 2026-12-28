/** The body tab: a person walking or holding a pose, shaped by touch. */
import type { Pose } from '../../body/pose.ts'
import { grounded, POSES } from '../../body/poses.ts'
import { atEase } from '../../life/ease.ts'
import type { Person } from '../../person/person.ts'
import type { Measures } from '../../person/targets.ts'
import type { Vec3 } from '../../person/vec.ts'
import { shared } from '../../motion/files.ts'
import { createRig, type Rig } from '../../motion/solver.ts'
import { gait, SPEED_RANGE, walk, type Frame } from '../../motion/walk.ts'
import { floorMarks } from '../../render/bodyMesh.ts'
import { choices, slider } from '../shell/controls.ts'
import { meter } from '../shell/meter.ts'
import { locale, say } from '../shell/language.ts'
import type { View } from '../shell/view.ts'
import { wholeBuilder } from '../person/builder.ts'
import { figure, replace, type Figure } from '../person/figure.ts'
import { liftOf } from '../person/pace.ts'
import { createPresence } from '../person/presence.ts'
import { anotherPerson, bodyControls } from './controls.ts'

const SHOWN = [{ id: 'walk', label: 'Andar' }, { id: 'stand', label: 'Em pé' }, { id: 'armsHigh', label: 'Braços no alto' }, { id: 'squat', label: 'Agachar' }]

export const view: View = {
  id: 'body',
  label: 'Corpo',
  order: 1,
  mount({ stage, store, panel, arrived }) {
    const query = new URLSearchParams(location.search)
    let speed = Number(query.get('v') ?? 1.26), pose = query.get('pose') ?? 'walk'
    let shown: { figure: Figure; rig: Rig; measures: Measures; person: Person; stands: Pose } | undefined

    // from the soles to the crown, or to the hands, clear of the tabs above
    const view = (p: Person): [number, number] => {
      const top = p.height * (pose.startsWith('arms') ? 1.26 : 1)
      return [top * 0.545, top * 1.2]
    }
    choices(panel, SHOWN, pose, (id) => {
      pose = id
      if (shown) stage.follow(...view(shown.person))
    })
    const controls = bodyControls(panel, store)
    slider(panel, { label: 'Velocidade', min: SPEED_RANGE[0], max: SPEED_RANGE[1], step: 0.05, value: speed, show: (v) => `${(v * 3.6).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km/h`, input: (v) => (speed = v) })
    anotherPerson(panel, store)

    const costs = meter({ person: 'pessoa', folds: 'dobras', move: 'movimento' })
    const info = ((window as unknown as { STATS: Record<string, number> }).STATS = {} as Record<string, number>)
    const presence = createPresence()
    const build = wholeBuilder({
      ready(built, changeMs, stood) {
        const { person, whole: { measures }, buildMs } = built, next = stood ?? figure(built, shown?.figure.handOver())
        replace(stage.scene, shown?.figure, next)
        // the camera stays where it was turned to and follows only the size of a new person
        const [y, height] = view(person)
        if (shown) stage.follow(y, height)
        else stage.look([0, y, 0], height, Number(query.get('az') ?? 55))
        presence.meet(person, built.whole, next)
        shown = { figure: next, rig: createRig(measures), measures, person, stands: grounded(measures, atEase(person)) }
        if (stood) previous = undefined
        costs?.add('person', changeMs)
        info.buildMs = Math.round(buildMs)
        info.changeMs = Math.round(changeMs)
        arrived()
        Object.assign(window, { PERSON: true })
      },
      near(near, person, grey, changeMs) {
        if (!shown) return
        shown.figure.reshape(near, grey)
        stage.follow(...view(person))
        presence.meet(person, near.shape, shown.figure)
        shown = { ...shown, measures: near.shape.measures, person, stands: grounded(near.shape.measures, atEase(person)) }
        info.nearMs = Math.round(changeMs)
      },
      lids: (lids) => shown?.figure.learn(lids),
      moves: (moves) => shown?.figure.wear(moves),
      failed: (why) => panel.replaceChildren(`${say('A pessoa não carregou')} (${why}).`),
    })

    // somebody stands until the curves are here
    const from = shared()
    from.bring('walk').catch((why: Error) => { console.error(why); panel.replaceChildren(`${say('O movimento não carregou')} (${why.message}).`) })
    const marks = floorMarks()
    stage.scene.add(marks.object)
    let phase = 0, distance = 0, going = speed
    let previous: Frame | undefined
    const stop = stage.onFrame((time, delta) => {
      if (!shown) return
      const { rig, measures, person } = shown, before = performance.now(), held = pose === 'stand' || (pose === 'walk' && !from.known) ? shown.stands : POSES[pose] && grounded(measures, POSES[pose])
      if (held) {
        const moved = performance.now()
        presence.show(held, delta, { viewer: stage.camera.position.toArray() })
        costs?.add('folds', performance.now() - moved)
        costs?.add('move', moved - before)
      } else {
        // the speed changes over a step, and the gait keeps its place in the stride while it does
        going += (speed - going) * Math.min(1, delta * 3)
        const g = gait(person, rig, going)
        if (query.has('t')) (phase = time / g.period), (distance = going * time)
        else (phase += delta / g.period), (distance += going * delta)
        previous = walk(rig, person, going, phase * g.period, previous?.angles)
        const moved = performance.now()
        const { rotations, translation: [x, y, z] } = previous.pose
        // a finger on a control changes the bones faster than a walk can be found for them
        const lift = measures === rig.measures ? 0 : liftOf(rig.rest, measures.rest as Vec3[], previous.pose)
        presence.show({ rotations, translation: [x, y + lift, z - previous.travelled] }, delta, { viewer: stage.camera.position.toArray() })
        costs?.add('folds', performance.now() - moved)
        costs?.add('move', moved - before)
        marks.move(distance)
      }
      Object.assign(info, { frameMs: stage.stats.frameMs, drawCalls: stage.stats.drawCalls, triangles: stage.stats.triangles })
    })

    const ask = (p: Person) => build.ask(controls.show(p))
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
