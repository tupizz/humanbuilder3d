/** The person tab: a whole person who stands, walks and can be turned. */
import * as THREE from 'three/webgpu'
import { axisAngle, mul } from '../../body/quat.ts'
import { bone } from '../../body/skeleton.ts'
import { Mover, type Command } from '../../motion/mover.ts'
import { createRig } from '../../motion/solver.ts'
import type { Person } from '../../person/person.ts'
import { anotherPerson, bodyControls } from '../body/controls.ts'
import { choices } from '../shell/controls.ts'
import type { View } from '../shell/view.ts'
import { wholeBuilder } from './builder.ts'
import { figure, type Figure } from './figure.ts'

const ACTIONS: { id: string; label: string; command: Command }[] = [
  { id: 'stop', label: 'Parar', command: { action: 'stop' } },
  { id: 'walk', label: 'Andar', command: { action: 'walk' } },
]

export const view: View = {
  id: 'person',
  label: 'Pessoa',
  order: 0,
  mount({ stage, store, panel }) {
    // For pictures: ?turn=degrees of the head, ?focus=head|neck, ?az=, ?do=walk, ?t= a still moment, ?ui=0.
    const query = new URLSearchParams(location.search), focus = query.get('focus'), turn = (Number(query.get('turn') ?? 0) * Math.PI) / 180
    let action = ACTIONS.find((a) => a.id === query.get('do')) ?? ACTIONS[0]
    const sheet = document.querySelector<HTMLElement>('#sheet')!
    sheet.hidden = query.get('ui') === '0'
    choices(panel, ACTIONS, action.id, (id) => {
      action = ACTIONS.find((a) => a.id === id)!
      shown?.mover.command(action.command)
    })
    const controls = bodyControls(panel, store)
    anotherPerson(panel, store)

    const world = new THREE.Group(), fov = stage.camera.fov, nearest = stage.controls.minDistance
    stage.scene.add(world)
    stage.controls.minDistance = 0.3
    if (focus) (stage.camera.fov = 11), stage.camera.updateProjectionMatrix()
    const report = { stats: stage.stats, buildMs: 0, changeMs: 0, firstMs: 0 }
    Object.assign(window, { PERSONVIEW: report })

    let shown: { figure: Figure; mover: Mover; person: Person } | undefined
    const drop = () => {
      if (!shown) return
      world.remove(shown.figure.object)
      shown.figure.dispose()
    }
    const build = wholeBuilder((built, changeMs) => {
      const { person, whole } = built, mover = new Mover(createRig(whole.measures), person), next = figure(built)
      mover.command(action.command)
      const close = { head: [whole.head.origin[1] - 0.02, 0.4], neck: [whole.head.origin[1] - 0.1, 0.5] }[focus ?? ''] ?? [person.height * 0.52, person.height * 1.2]
      if (!shown) stage.look([0, close[0], 0], close[1], Number(query.get('az') ?? 25))
      else if (shown.person.height !== person.height) stage.follow(close[0], close[1])
      drop()
      world.add(next.object)
      shown = { figure: next, mover, person }
      report.buildMs = built.buildMs
      report.changeMs = changeMs
      report.firstMs ||= performance.now()
      ;(window as unknown as { PERSON: boolean }).PERSON = true
    }, (why) => panel.replaceChildren(`A pessoa não carregou (${why}).`))

    const stop = stage.onFrame((time, delta) => {
      if (!shown) return
      const { mover, figure } = shown
      let frame = mover.advance(query.has('t') ? 0 : Math.min(delta, 0.05))
      if (query.has('t')) while (mover.time < time) frame = mover.advance(1 / 60)
      const rotations = frame.pose.rotations.slice()
      // a turn of the head is shared by the two neck bones and the head itself
      if (turn) for (const [name, share] of [['neck_01', 0.25], ['neck_02', 0.3], ['head', 0.45]] as const) rotations[bone(name)] = mul(axisAngle([0, 1, 0], turn * share), rotations[bone(name)])
      figure.pose({ ...frame.pose, rotations })
      world.position.set(-frame.com[0], 0, -frame.com[2])
    })
    const ask = (p: Person) => build.ask(controls.show(p)), unsubscribe = store.subscribe(ask)
    ask(store.get())

    return () => {
      stop()
      unsubscribe()
      build.stop()
      drop()
      stage.scene.remove(world)
      stage.controls.minDistance = nearest
      stage.camera.fov = fov
      stage.camera.updateProjectionMatrix()
      sheet.hidden = false
      panel.replaceChildren()
    }
  },
}
