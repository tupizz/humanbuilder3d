/** The movement tab: the same person doing whatever is tapped, one thing into the next. */
import * as THREE from 'three/webgpu'
import type { MoveName } from '../../character/lists.ts'
import { shared } from '../../motion/files.ts'
import type { Command } from '../../motion/mover.ts'
import type { Person } from '../../person/person.ts'
import type { Built } from '../../three/workshop.ts'
import { anotherPerson, bodyControls } from '../body/controls.ts'
import { dye } from '../../render/dye.ts'
import { orderOf } from '../person/view.ts'
import { wholeBuilder } from '../person/builder.ts'
import { figure, replace, type Figure } from '../person/figure.ts'
import { createPace, type Pace } from '../person/pace.ts'
import { createPresence } from '../person/presence.ts'
import { choices } from '../shell/controls.ts'
import { meter } from '../shell/meter.ts'
import { say } from '../shell/language.ts'
import type { View } from '../shell/view.ts'
import { SPACING, terrain } from './terrain.ts'

const ACTIONS: { id: MoveName | 'up' | 'down' | 'stop'; label: string; command: Command }[] = [
  { id: 'walk', label: 'Andar', command: { action: 'walk' } },
  { id: 'run', label: 'Correr', command: { action: 'run' } },
  { id: 'wave', label: 'Acenar', command: { action: 'wave' } },
  { id: 'talk', label: 'Conversar', command: { action: 'talk' } },
  { id: 'crouch', label: 'Agachar', command: { action: 'crouch', depth: 1 } },
  { id: 'up', label: 'Subir', command: { action: 'stairs', direction: 'up' } },
  { id: 'down', label: 'Descer', command: { action: 'stairs', direction: 'down' } },
  { id: 'stop', label: 'Parar', command: { action: 'stop' } },
]

export const view: View = {
  mount({ stage, store, panel, arrived }) {
    const query = new URLSearchParams(location.search)
    const { move } = store, asked = ACTIONS.find((a) => a.id === query.get('do')) ?? ACTIONS.find((a) => a.id === move?.name)
    // Keep the options the character brings, including the width of a wave.
    let action = asked && asked.id === move?.name ? { ...asked, command: orderOf(move) } : asked ?? ACTIONS[0]
    // the studio floor would hide whatever is below the first level
    const studioFloor = stage.scene.children.find((o) => o instanceof THREE.Mesh && o.geometry.type === 'CircleGeometry')
    if (studioFloor) studioFloor.visible = false

    const buttons = choices(panel, ACTIONS, action.id, (id) => {
      if (id === 'wave' && action.id === 'walk') moving?.pace.command({ action: 'stop' })
      action = ACTIONS.find((a) => a.id === id)!
      const name = action.id
      store.does(name === 'stop' || name === 'up' || name === 'down' ? undefined : { name })
      climbing = false
      moving?.pace.command(action.command)
    })

    /** on the steps of the flight that was asked for */
    let climbing = false
    const landed = () => {
      action = ACTIONS.find((a) => a.id === 'stop')!
      climbing = false
      for (const [i, button] of [...buttons.children].entries()) button.setAttribute('aria-pressed', String(ACTIONS[i] === action))
    }

    const controls = bodyControls(panel, store)
    anotherPerson(panel, store)

    // asked for now, so that they come while the first body is made
    shared().bring('walk').catch(() => {})
    const failed = (why: string) => panel.replaceChildren(`${say('O movimento não carregou')} (${why}).`)
    let moving: { built: Built; figure: Figure; pace: Pace; floor: ReturnType<typeof terrain>; person: Person; level: number } | undefined
    const world = new THREE.Group()
    stage.scene.add(world)
    // the dark under the soles lies on the steps too, above the lines across them
    stage.floor.height = (x, z) => (moving ? moving.pace.mover.ground(x - world.position.x, z - world.position.z) + world.position.y + 0.002 : 0)
    const info = ((window as unknown as { STATS: Record<string, number | string> }).STATS = {} as Record<string, number | string>)

    const costs = meter({ person: 'pessoa', folds: 'dobras', move: 'movimento' })
    const presence = createPresence()
    const build = wholeBuilder({
      ready(built, changeMs, stood) {
        const { person, whole: { measures }, buildMs } = built, old = moving, again = !stood, next = stood ?? figure(built, old?.figure.handOver())
        // somebody new starts on a flat floor with what the marked button says
        const pace = again && old ? old.pace : createPace(measures, person, action.command, failed)
        // the same person goes on over the same floor
        if (again) pace.again(measures, person)
        const floor = again && old ? old.floor : terrain(() => pace.mover.flights, (x, z) => pace.mover.ground(x, z))
        if (moving) stage.follow(person.height * 0.545, person.height * 1.25)
        else stage.look([0, person.height * 0.545, 0], person.height * 1.25, Number(query.get('az') ?? 82))
        if (old && !again) world.remove(old.floor.object), old.floor.dispose()
        replace(world, old?.figure, next)
        world.add(floor.object)
        dye(next.object, person.seed, store.clothes)
        presence.meet(person, built.whole, next)
        moving = { built, figure: next, pace, floor, person, level: again && old ? old.level : 0 }
        info.buildMs = Math.round(buildMs)
        info.changeMs = Math.round(changeMs)
        costs?.add('person', changeMs)
        arrived()
        Object.assign(window, { PERSON: true })
      },
      near(near, person, grey, changeMs) {
        if (!moving) return
        moving.figure.reshape(near, grey)
        moving.pace.reshape(near.shape.measures)
        presence.meet(person, near.shape, moving.figure)
        stage.follow(person.height * 0.545, person.height * 1.25)
        moving.person = person
        info.nearMs = Math.round(changeMs)
      },
      lids: (lids) => moving?.figure.learn(lids),
      moves: (moves) => moving?.figure.wear(moves),
      failed: (why) => panel.replaceChildren(`${say('A pessoa não carregou')} (${why}).`),
    })

    // somebody stands until the curves are here; when they cannot be had the page says so, and nobody moves some other way
    let moved = 0
    const stop = stage.onFrame((time, delta) => {
      if (!moving) return
      const { pace, floor } = moving
      pace.wear(moving.built.lap)
      // ?t= shows one moment, reached in the same steps every time
      const before = performance.now()
      let frame = pace.advance(query.has('t') ? 0 : Math.min(delta, 0.05))
      if (query.has('t') && pace.ready) while (pace.mover.time < time) frame = pace.advance(1 / 60)
      const done = performance.now(), { mover } = pace
      if (action.command.action === 'stairs') {
        if (frame.state === 'up' || frame.state === 'down') climbing = true
        else if (climbing && frame.state === 'stand') landed()
      }
      moved += (done - before - moved) * 0.05
      presence.show(frame.pose, delta, { viewer: stage.camera.position.clone().sub(world.position).toArray() })
      costs?.add('move', done - before)
      costs?.add('folds', performance.now() - done)
      // the camera goes with the person: the floor moves under them, and sinks or rises on stairs
      const z = frame.com[2]
      // on the way down it looks at the floor a little ahead, or the lower foot goes behind the sheet
      const at = frame.state === 'down' ? z + 0.3 : z, level = (mover.ground(0, at - 0.4) + mover.ground(0, at + 0.4)) / 2
      moving.level += (level - moving.level) * (query.has('t') ? 1 : Math.min(1, delta * 4))
      world.position.set(-frame.com[0], -moving.level, -z)
      moving.figure.object.position.y = pace.lift
      // real first steps and stops end some centimetres to one side: the strip has no marks along it, so it can come after
      floor.object.position.x += (frame.com[0] - floor.object.position.x) * Math.min(1, delta * 0.3)
      floor.update(z)
      floor.object.position.z = mover.flights.length ? 0 : pace.slide % SPACING
      Object.assign(info, { speed: Number(frame.speed.toFixed(2)), seconds: Number(mover.time.toFixed(1)), state: frame.state, z: Number(frame.com[2].toFixed(2)), moveMs: moved, frameMs: stage.stats.frameMs, drawCalls: stage.stats.drawCalls, triangles: stage.stats.triangles })
    })

    const ask = (p: Person) => build.ask(controls.show(p), store.clothes?.pieces)
    const unsubscribe = store.subscribe(ask)
    ask(store.get())

    return () => {
      stop()
      unsubscribe()
      build.stop(moving?.figure)
      moving?.floor.dispose()
      costs?.remove()
      stage.scene.remove(world)
      stage.floor.height = () => 0
      if (studioFloor) studioFloor.visible = true
      panel.replaceChildren()
    }
  },
}
