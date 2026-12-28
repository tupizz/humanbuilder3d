/** The movement tab: the same person doing whatever is tapped, one thing into the next. */
import * as THREE from 'three/webgpu'
import type { Command } from '../../motion/mover.ts'
import type { Person } from '../../person/person.ts'
import { anotherPerson, bodyControls } from '../body/controls.ts'
import { wholeBuilder } from '../person/builder.ts'
import { figure, replace, type Figure } from '../person/figure.ts'
import { createPace, type Pace } from '../person/pace.ts'
import { createPresence } from '../person/presence.ts'
import { choices } from '../shell/controls.ts'
import { meter } from '../shell/meter.ts'
import { say } from '../shell/language.ts'
import type { View } from '../shell/view.ts'
import { SPACING, terrain } from './terrain.ts'

const ACTIONS: { id: string; label: string; command: Command }[] = [
  { id: 'walk', label: 'Andar', command: { action: 'walk' } },
  { id: 'run', label: 'Correr', command: { action: 'run' } },
  { id: 'crouch', label: 'Agachar', command: { action: 'crouch', depth: 1 } },
  { id: 'up', label: 'Subir', command: { action: 'stairs', direction: 'up' } },
  { id: 'down', label: 'Descer', command: { action: 'stairs', direction: 'down' } },
  { id: 'stop', label: 'Parar', command: { action: 'stop' } },
]

export const view: View = {
  id: 'move',
  label: 'Movimento',
  order: 2,
  mount({ stage, store, panel }) {
    const query = new URLSearchParams(location.search)
    let action = ACTIONS.find((a) => a.id === query.get('do')) ?? ACTIONS[0]
    // the studio floor would hide whatever is below the first level
    const studioFloor = stage.scene.children.find((o) => o instanceof THREE.Mesh && o.geometry.type === 'CircleGeometry')
    if (studioFloor) studioFloor.visible = false

    choices(panel, ACTIONS, action.id, (id) => {
      action = ACTIONS.find((a) => a.id === id)!
      moving?.pace.command(action.command)
    })

    const controls = bodyControls(panel, store)
    anotherPerson(panel, store)

    let moving: { figure: Figure; pace: Pace; floor: ReturnType<typeof terrain>; person: Person; level: number; slide: number } | undefined
    const world = new THREE.Group()
    stage.scene.add(world)
    const drop = () => {
      if (!moving) return
      world.remove(moving.figure.object, moving.floor.object)
      moving.figure.dispose()
      moving.floor.dispose()
    }
    const info = ((window as unknown as { STATS: Record<string, number | string> }).STATS = {} as Record<string, number | string>)

    const costs = meter({ person: 'pessoa', folds: 'dobras', move: 'movimento' })
    const presence = createPresence()
    const build = wholeBuilder({
      ready(built, changeMs, again) {
        const { person, whole: { measures }, buildMs } = built, old = moving, next = figure(built, again ? old?.figure.handOver() : undefined)
        // somebody new starts on a flat floor, doing what was last asked unless that was a flight of stairs
        const pace = again && old ? old.pace : createPace(measures, person, action.command.action === 'stairs' ? undefined : action.command)
        // the same person goes on over the same floor
        const z = old?.pace.mover.current.com[2] ?? 0
        if (again) (pace.mover.flights.length ? pace.reshape : pace.again)(measures, person)
        const slide = again && old ? old.slide + pace.mover.current.com[2] - z : 0
        const floor = again && old ? old.floor : terrain(() => pace.mover.flights, (x, z) => pace.mover.ground(x, z))
        if (moving) stage.follow(person.height * 0.545, person.height * 1.25)
        else stage.look([0, person.height * 0.545, 0], person.height * 1.25, Number(query.get('az') ?? 82))
        if (old && !again) world.remove(old.floor.object), old.floor.dispose()
        replace(world, old?.figure, next)
        world.add(floor.object)
        presence.meet(person, built.whole, next)
        moving = { figure: next, pace, floor, person, level: again && old ? old.level : 0, slide }
        info.buildMs = Math.round(buildMs)
        info.changeMs = Math.round(changeMs)
        costs?.add('person', changeMs)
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

    let moved = 0
    const stop = stage.onFrame((time, delta) => {
      if (!moving) return
      const { pace, floor } = moving, { mover } = pace
      // ?t= shows one moment, reached in the same steps every time
      const before = performance.now()
      let frame = pace.advance(query.has('t') ? 0 : Math.min(delta, 0.05))
      if (query.has('t')) while (mover.time < time) frame = pace.advance(1 / 60)
      const done = performance.now()
      moved += (done - before - moved) * 0.05
      presence.show(frame.pose, delta, { viewer: stage.camera.position.clone().sub(world.position).toArray() })
      costs?.add('move', done - before)
      costs?.add('folds', performance.now() - done)
      // the camera goes with the person: the floor moves under them, and sinks or rises on stairs
      const z = frame.com[2]
      const level = (mover.ground(0, z - 0.4) + mover.ground(0, z + 0.4)) / 2
      moving.level += (level - moving.level) * Math.min(1, delta * 4)
      world.position.set(-frame.com[0], -moving.level, -z)
      moving.figure.object.position.y = pace.lift
      floor.update(z)
      floor.object.position.z = mover.flights.length ? 0 : moving.slide % SPACING
      Object.assign(info, { speed: Number(frame.speed.toFixed(2)), seconds: Number(mover.time.toFixed(1)), state: frame.state, z: Number(frame.com[2].toFixed(2)), moveMs: moved, frameMs: stage.stats.frameMs, drawCalls: stage.stats.drawCalls, triangles: stage.stats.triangles })
    })

    const ask = (p: Person) => build.ask(controls.show(p))
    const unsubscribe = store.subscribe(ask)
    ask(store.get())

    return () => {
      stop()
      unsubscribe()
      build.stop()
      costs?.remove()
      drop()
      stage.scene.remove(world)
      if (studioFloor) studioFloor.visible = true
      panel.replaceChildren()
    }
  },
}
