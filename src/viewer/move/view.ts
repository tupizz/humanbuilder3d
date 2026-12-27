/** The movement tab: the same person doing whatever is tapped, one thing into the next. */
import * as THREE from 'three/webgpu'
import type { Command } from '../../motion/mover.ts'
import type { People } from '../../motion/real/people.ts'
import { recorded, type Mobile } from '../../motion/real/recorded.ts'
import { createRig } from '../../motion/solver.ts'
import type { Person } from '../../person/person.ts'
import type { SkinMesh } from '../../render/bodyMesh.ts'
import { builder } from '../body/builder.ts'
import { anotherPerson, bodyControls } from '../body/controls.ts'
import { choices } from '../shell/controls.ts'
import { meter } from '../shell/meter.ts'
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
      moving?.mover.command(action.command)
    })

    const controls = bodyControls(panel, store)
    anotherPerson(panel, store)

    let moving: { mesh: SkinMesh; mover: People; floor: ReturnType<typeof terrain>; person: Person; level: number } | undefined
    const world = new THREE.Group()
    stage.scene.add(world)
    const drop = () => {
      if (!moving) return
      world.remove(moving.mesh.object, moving.floor.object)
      moving.mesh.dispose()
      moving.floor.dispose()
    }
    const info = ((window as unknown as { STATS: Record<string, number | string> }).STATS = {} as Record<string, number | string>)

    const costs = meter({ person: 'pessoa', folds: 'dobras', move: 'movimento' })
    const build = builder(({ person, measures, buildMs, mesh }, changeMs) => {
      const mover = moves!(createRig(measures), person)
      const floor = terrain(() => mover.flights, (x, z) => mover.ground(x, z))
      // somebody new starts on a flat floor, doing what was last asked unless that was a flight of stairs
      if (action.command.action !== 'stairs') mover.command(action.command)
      if (moving) stage.follow(person.height * 0.545, person.height * 1.25)
      else stage.look([0, person.height * 0.545, 0], person.height * 1.25, Number(query.get('az') ?? 82))
      drop()
      world.add(mesh.object, floor.object)
      moving = { mesh, mover, floor, person, level: 0 }
      info.buildMs = Math.round(buildMs)
      info.changeMs = Math.round(changeMs)
      costs?.add('person', changeMs)
      ;(window as unknown as { PERSON: boolean }).PERSON = true
    }, (why) => {
      panel.replaceChildren(`O corpo não carregou (${why}).`)
    })

    let moved = 0
    const stop = stage.onFrame((time, delta) => {
      if (!moving) return
      const { mesh, mover, floor } = moving
      // ?t= shows one moment, reached in the same steps every time
      const before = performance.now()
      let frame = mover.advance(query.has('t') ? 0 : Math.min(delta, 0.05))
      if (query.has('t')) while (mover.time < time) frame = mover.advance(1 / 60)
      const done = performance.now()
      moved += (done - before - moved) * 0.05
      mesh.pose(frame.pose, 0)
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

    let moves: Mobile | undefined, gone = false
    const ask = (p: Person) => { const shown = controls.show(p); if (moves) build.ask(shown) }
    const unsubscribe = store.subscribe(ask)
    recorded().then((made) => { moves = made; if (!gone) ask(store.get()) }, (why: Error) => { if (!gone) panel.replaceChildren(`O movimento não carregou (${why.message}).`) })

    return () => {
      gone = true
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
