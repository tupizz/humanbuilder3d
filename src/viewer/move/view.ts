/** The movement tab: the same person doing whatever is tapped, one thing into the next. */
import * as THREE from 'three/webgpu'
import { shared } from '../../motion/files.ts'
import type { Command } from '../../motion/mover.ts'
import { move, type Moving } from '../../motion/moves.ts'
import { createRig } from '../../motion/solver.ts'
import type { Person } from '../../person/person.ts'
import { anotherPerson, bodyControls } from '../body/controls.ts'
import { wholeBuilder } from '../person/builder.ts'
import { figure, type Figure } from '../person/figure.ts'
import { createPresence } from '../person/presence.ts'
import { choices } from '../shell/controls.ts'
import { meter } from '../shell/meter.ts'
import { say } from '../shell/language.ts'
import type { View } from '../shell/view.ts'
import { terrain } from './terrain.ts'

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
      if (moving) tell(moving.mover)
    })

    const controls = bodyControls(panel, store)
    anotherPerson(panel, store)

    const from = shared()
    // asked for now, so that they come while the first body is made
    from.bring('walk').catch(() => {})
    let moving: { figure: Figure; mover: Moving; floor: ReturnType<typeof terrain>; person: Person; level: number } | undefined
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
      ready(built, changeMs) {
        const { person, whole: { measures }, buildMs } = built, next = figure(built)
        const mover = move(createRig(measures), person, from)
        const floor = terrain(() => mover.flights, (x, z) => mover.ground(x, z))
        // somebody new starts on a flat floor, doing what was last asked unless that was a flight of stairs
        if (action.command.action !== 'stairs') tell(mover)
        if (moving) stage.follow(person.height * 0.545, person.height * 1.25)
        else stage.look([0, person.height * 0.545, 0], person.height * 1.25, Number(query.get('az') ?? 82))
        drop()
        world.add(next.object, floor.object)
        presence.meet(built, next)
        moving = { figure: next, mover, floor, person, level: 0 }
        info.buildMs = Math.round(buildMs)
        info.changeMs = Math.round(changeMs)
        costs?.add('person', changeMs)
        Object.assign(window, { PERSON: true })
      },
      lids: (lids) => moving?.figure.learn(lids),
      moves: (moves) => moving?.figure.wear(moves),
      failed: (why) => panel.replaceChildren(`${say('A pessoa não carregou')} (${why}).`),
    })

    // somebody stands until the curves are here; when they cannot be had the page says so, and nobody moves some other way
    const tell = (mover: Moving) => void mover.command(action.command)?.catch((why: Error) => { if (moving?.mover === mover) panel.replaceChildren(`${say('O movimento não carregou')} (${why.message}).`) })
    let moved = 0
    const stop = stage.onFrame((time, delta) => {
      if (!moving) return
      const { mover, floor } = moving
      // ?t= shows one moment, reached in the same steps every time
      const before = performance.now()
      let frame = mover.advance(query.has('t') ? 0 : Math.min(delta, 0.05))
      if (query.has('t') && from.known) while (mover.time < time) frame = mover.advance(1 / 60)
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
      // real first steps and stops end some centimetres to one side: the strip has no marks along it, so it can come after
      floor.object.position.x += (frame.com[0] - floor.object.position.x) * Math.min(1, delta * 0.3)
      floor.update(z)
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
