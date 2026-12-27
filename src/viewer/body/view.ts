/** The body tab: a person walking, shaped by touch. */
import { correctiveWeights } from '../../body/correctives.ts'
import type { Shape } from '../../body/live.ts'
import { grounded, POSES } from '../../body/poses.ts'
import { measure } from '../../person/measure.ts'
import { limits, weightOf, type Person, type PersonPatch } from '../../person/person.ts'
import type { JoinedPerson } from '../../person/join.ts'
import { createRig, type Rig } from '../../motion/solver.ts'
import { gait, SPEED_RANGE, walk, type Frame } from '../../motion/walk.ts'
import { bodyMesh, floorMarks, type BodyMesh } from '../../render/bodyMesh.ts'
import { slider } from '../shell/controls.ts'
import type { View } from '../shell/view.ts'

interface Built { person: Person; joined: JoinedPerson; cloth: Uint8Array; buildMs: number }
interface Shaped { person: Person; shapes: Record<string, Shape>; /** once the last ones are in */ shapesMs?: number }

const number = (v: number, digits = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })
const sexName = (v: number) => (v === 0 ? 'mulher' : v === 1 ? 'homem' : `${number(v * 100)}%`)

export const view: View = {
  id: 'body',
  label: 'Corpo',
  order: 1,
  mount({ stage, store, panel }) {
    const query = new URLSearchParams(location.search)
    let speed = Number(query.get('v') ?? 1.26)
    let shown: { mesh: BodyMesh; rig: Rig; person: Person } | undefined

    const readout = document.createElement('div')
    readout.className = 'readout'
    const weight = document.createElement('strong')
    const controls = document.createElement('div')
    controls.className = 'choices'
    const another = document.createElement('button')
    another.type = 'button'
    another.textContent = 'Outra pessoa'
    controls.append(another)
    readout.append(weight, controls)
    panel.append(readout)

    const set = (patch: PersonPatch) => store.set(patch)
    const start = store.get()
    const range = (p: Person) => limits(p.age, p.sex)
    const height = slider(panel, { label: 'Altura', min: range(start).height[0] * 100, max: range(start).height[1] * 100, step: 1, value: start.height * 100, show: (v) => `${number(v)} cm`, input: (v) => set({ height: v / 100 }) })
    const age = slider(panel, { label: 'Idade', min: 18, max: 90, step: 1, value: start.age, show: (v) => `${v} anos`, input: (v) => set({ age: v }) })
    const fat = slider(panel, { label: 'Gordura', min: range(start).fat[0] * 100, max: range(start).fat[1] * 100, step: 1, value: start.fat * 100, show: (v) => `${number(v)}%`, input: (v) => set({ fat: v / 100 }) })
    const muscle = slider(panel, { label: 'Músculo', min: range(start).muscle[0], max: range(start).muscle[1], step: 0.1, value: start.muscle, show: (v) => number(v, 1), input: (v) => set({ muscle: v }) })
    const sex = slider(panel, { label: 'Sexo', min: 0, max: 1, step: 0.05, value: start.sex, show: sexName, input: (v) => set({ sex: v, fatPattern: 0.25 + 0.5 * v }) })
    slider(panel, { label: 'Velocidade', min: SPEED_RANGE[0], max: SPEED_RANGE[1], step: 0.05, value: speed, show: (v) => `${number(v * 3.6, 1)} km/h`, input: (v) => (speed = v) })
    another.addEventListener('click', () => store.shuffle())

    const show = (p: Person) => {
      const r = range(p)
      height.set(p.height * 100, r.height[0] * 100, r.height[1] * 100)
      age.set(p.age)
      fat.set(p.fat * 100, r.fat[0] * 100, r.fat[1] * 100)
      muscle.set(p.muscle, ...r.muscle)
      sex.set(p.sex)
      weight.textContent = `${number(weightOf(p))} kg`
    }

    // one build at a time, and only the newest request after it
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    let busy = false, waiting: Person | undefined, asked = 0
    const ask = (p: Person) => {
      show(p)
      if (busy) return void (waiting = p)
      busy = true
      asked = performance.now()
      worker.postMessage(p)
    }
    const info = ((window as unknown as { STATS: Record<string, number> }).STATS = {} as Record<string, number>)
    worker.onmessage = ({ data }: MessageEvent<Built | Shaped>) => {
      if ('shapes' in data) {
        if (shown && JSON.stringify(shown.person) === JSON.stringify(data.person)) shown.mesh.shape(data.shapes)
        if (data.shapesMs) info.shapesMs = Math.round(data.shapesMs)
        return
      }
      busy = false
      const rig = createRig(measure(data.person))
      const mesh = bodyMesh(data.joined, data.cloth, rig.measures)
      stage.scene.add(mesh.object)
      if (shown) {
        stage.scene.remove(shown.mesh.object)
        shown.mesh.dispose()
      }
      shown = { mesh, rig, person: data.person }
      previous = undefined
      info.buildMs = Math.round(data.buildMs)
      info.changeMs = Math.round(performance.now() - asked)
      stage.look([0, data.person.height * 0.5, 0], data.person.height * 1.12, Number(query.get('az') ?? 55))
      ;(window as unknown as { PERSON: boolean }).PERSON = true
      if (waiting) {
        const next = waiting
        waiting = undefined
        ask(next)
      }
    }

    const marks = floorMarks()
    stage.scene.add(marks.object)
    let phase = 0, distance = 0, going = speed
    let previous: Frame | undefined
    const stop = stage.onFrame((time, delta) => {
      if (!shown) return
      // the speed changes over a step, and the gait keeps its place in the stride while it does
      going += (speed - going) * Math.min(1, delta * 3)
      const g = gait(shown.person, shown.rig, going)
      if (query.has('t')) (phase = time / g.period), (distance = going * time)
      else (phase += delta / g.period), (distance += going * delta)
      previous = walk(shown.rig, shown.person, going, phase * g.period, previous?.angles)
      // ?pose= holds a hard pose instead, to look at the folds on the real page
      const held = POSES[query.get('pose') ?? '']
      const angles = held ?? previous.angles
      shown.mesh.pose(held ? grounded(shown.rig.measures, held) : previous.pose, held ? 0 : previous.travelled, correctiveWeights(angles))
      marks.move(distance)
      Object.assign(info, { frameMs: stage.stats.frameMs, drawCalls: stage.stats.drawCalls, triangles: stage.stats.triangles })
    })

    const unsubscribe = store.subscribe(ask)
    ask(start)

    return () => {
      stop()
      unsubscribe()
      worker.terminate()
      if (shown) (stage.scene.remove(shown.mesh.object), shown.mesh.dispose())
      stage.scene.remove(marks.object)
      panel.replaceChildren()
    }
  },
}
