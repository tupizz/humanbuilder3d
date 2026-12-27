/** The movement tab: the same person doing whatever is tapped, one thing into the next. */
import * as THREE from 'three/webgpu'
import type { JoinedPerson } from '../../person/join.ts'
import { correctiveWeights } from '../../body/correctives.ts'
import { Mover, type Command } from '../../motion/mover.ts'
import { createRig } from '../../motion/solver.ts'
import { measure } from '../../person/measure.ts'
import { limits, weightOf, type Person } from '../../person/person.ts'
import { bodyMesh, type BodyMesh } from '../../render/bodyMesh.ts'
import { choices, slider } from '../shell/controls.ts'
import type { View } from '../shell/view.ts'
import { terrain } from './terrain.ts'

interface Built { person: Person; joined: JoinedPerson; cloth: Uint8Array; buildMs: number }

const ACTIONS: { id: string; label: string; command: Command }[] = [
  { id: 'walk', label: 'Andar', command: { action: 'walk' } },
  { id: 'run', label: 'Correr', command: { action: 'run' } },
  { id: 'crouch', label: 'Agachar', command: { action: 'crouch', depth: 1 } },
  { id: 'up', label: 'Subir', command: { action: 'stairs', direction: 'up' } },
  { id: 'down', label: 'Descer', command: { action: 'stairs', direction: 'down' } },
  { id: 'stop', label: 'Parar', command: { action: 'stop' } },
]

const number = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 0 })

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

    const readout = document.createElement('div')
    readout.className = 'readout'
    const weight = document.createElement('strong')
    const another = document.createElement('button')
    another.type = 'button'
    another.textContent = 'Outra pessoa'
    const one = document.createElement('div')
    one.className = 'choices'
    one.append(another)
    readout.append(weight, one)
    panel.append(readout)

    choices(panel, ACTIONS, action.id, (id) => {
      action = ACTIONS.find((a) => a.id === id)!
      moving?.mover.command(action.command)
    })

    const start = store.get()
    const range = (p: Person) => limits(p.age, p.sex)
    const height = slider(panel, { label: 'Altura', min: range(start).height[0] * 100, max: range(start).height[1] * 100, step: 1, value: start.height * 100, show: (v) => `${number(v)} cm`, input: (v) => store.set({ height: v / 100 }) })
    const fat = slider(panel, { label: 'Gordura', min: range(start).fat[0] * 100, max: range(start).fat[1] * 100, step: 1, value: start.fat * 100, show: (v) => `${number(v)}%`, input: (v) => store.set({ fat: v / 100 }) })
    const age = slider(panel, { label: 'Idade', min: 18, max: 90, step: 1, value: start.age, show: (v) => `${v} anos`, input: (v) => store.set({ age: v }) })
    another.addEventListener('click', () => store.shuffle())

    const show = (p: Person) => {
      const r = range(p)
      height.set(p.height * 100, r.height[0] * 100, r.height[1] * 100)
      fat.set(p.fat * 100, r.fat[0] * 100, r.fat[1] * 100)
      age.set(p.age)
      weight.textContent = `${number(weightOf(p))} kg`
    }

    let moving: { mesh: BodyMesh; mover: Mover; floor: ReturnType<typeof terrain>; person: Person; level: number } | undefined
    const world = new THREE.Group()
    stage.scene.add(world)
    const drop = () => {
      if (!moving) return
      world.remove(moving.mesh.object, moving.floor.object)
      moving.mesh.dispose()
      moving.floor.dispose()
    }
    const info = ((window as unknown as { STATS: Record<string, number | string> }).STATS = {} as Record<string, number | string>)

    // one build at a time, and only the newest request after it
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    let busy = false, waiting: Person | undefined
    const ask = (p: Person) => {
      show(p)
      if (busy) return void (waiting = p)
      busy = true
      worker.postMessage(p)
    }
    worker.onmessage = ({ data }: MessageEvent<Built>) => {
      busy = false
      const measures = measure(data.person)
      const mesh = bodyMesh(data.joined, data.cloth, measures)
      const mover = new Mover(createRig(measures), data.person)
      const floor = terrain(() => mover.flights, (x, z) => mover.ground(x, z))
      // somebody new starts on a flat floor, doing what was last asked unless that was a flight of stairs
      if (action.command.action !== 'stairs') mover.command(action.command)
      drop()
      world.add(mesh.object, floor.object)
      moving = { mesh, mover, floor, person: data.person, level: 0 }
      info.buildMs = Math.round(data.buildMs)
      stage.look([0, data.person.height * 0.5, 0], data.person.height * 1.2, Number(query.get('az') ?? 82))
      ;(window as unknown as { PERSON: boolean }).PERSON = true
      if (waiting) {
        const next = waiting
        waiting = undefined
        ask(next)
      }
    }

    let moved = 0
    const stop = stage.onFrame((time, delta) => {
      if (!moving) return
      const { mesh, mover, floor } = moving
      // ?t= shows one moment, reached in the same steps every time
      const before = performance.now()
      let frame = mover.advance(query.has('t') ? 0 : Math.min(delta, 0.05))
      if (query.has('t')) while (mover.time < time) frame = mover.advance(1 / 60)
      moved += (performance.now() - before - moved) * 0.05
      mesh.pose(frame.pose, 0, correctiveWeights(frame.angles))
      // the camera goes with the person: the floor moves under them, and sinks or rises on stairs
      const z = frame.com[2]
      const level = (mover.ground(0, z - 0.4) + mover.ground(0, z + 0.4)) / 2
      moving.level += (level - moving.level) * Math.min(1, delta * 4)
      world.position.set(-frame.com[0], -moving.level, -z)
      floor.update(z)
      Object.assign(info, { speed: Number(frame.speed.toFixed(2)), seconds: Number(mover.time.toFixed(1)), state: frame.state, z: Number(frame.com[2].toFixed(2)), moveMs: moved, frameMs: stage.stats.frameMs, drawCalls: stage.stats.drawCalls, triangles: stage.stats.triangles })
    })

    const unsubscribe = store.subscribe(ask)
    ask(start)

    return () => {
      stop()
      unsubscribe()
      worker.terminate()
      drop()
      stage.scene.remove(world)
      if (studioFloor) studioFloor.visible = true
      panel.replaceChildren()
    }
  },
}
