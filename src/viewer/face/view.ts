// The face tab: the whole person seen close, whose eyes follow a finger, with a few controls.
import * as THREE from 'three/webgpu'
import { inRange } from '../../person/range.ts'
import { folding } from '../../render/bodyMesh.ts'
import { createActor } from '../person/actor.ts'
import { say } from '../shell/language.ts'
import type { View } from '../shell/view.ts'
import { faceControls } from './controls.ts'

export const view: View = {
  id: 'face',
  label: 'Rosto',
  order: 2,
  mount({ stage, store, panel, arrived }) {
    const near = stage.controls.minDistance
    stage.controls.minDistance = 0.2
    // For pictures: ?az=degrees, ?focus=eye|nose|mouth|ear, ?ui=0 hides the controls.
    const query = new URLSearchParams(location.search)
    const sheet = document.querySelector<HTMLElement>('#sheet')!
    if (query.get('ui') === '0') sheet.hidden = true

    // ?clay=1 shows the bare form, to judge it under the same lights as the skin.
    const clay = query.get('clay') === '1' ? folding(new THREE.MeshStandardNodeMaterial({ color: 0xb8b0a8, roughness: 0.75 })) : undefined
    const actor = createActor({
      stage, finger: true, command: { action: 'stop' },
      enter({ person, head, figure, middle, before }) {
        if (clay) figure.hair.visible = false
        if (clay) figure.object.traverse((o) => { if (o instanceof THREE.SkinnedMesh && !Array.isArray(o.material)) o.material = clay })
        const y = head.origin[1] - 0.012, l = head.landmarks
        arrived()
        Object.assign(window, { PERSON: true })
        const close: Record<string, [[number, number, number], number]> = {
          eye: [[(l.en[0] + l.ex[0]) / 2, l.en[1], l.en[2]], 0.055],
          nose: [[0, l.sn[1] + 0.012, l.sn[2]], 0.09],
          mouth: [l.sto, 0.085],
          ear: [[l.t[0], l.t[1], l.t[2] - 0.012], 0.095],
        }
        const [target, height] = close[query.get('focus') ?? ''] ?? [[0, y, head.origin[2]] as [number, number, number], 0.34]
        if (before?.seed === person.seed) stage.follow(middle.y + target[1] - head.origin[1], height)
        else stage.look(middle.clone().add(new THREE.Vector3(...target)).sub(new THREE.Vector3(...head.origin)).toArray(), height, Number(query.get('az') ?? 0))
      },
      failed: (why) => panel.replaceChildren(`${say('O rosto não carregou')} (${why}).`),
    })
    // Read by src/viewer/face/shots.ts to report times and sizes.
    Object.assign(window, { FACE: Object.assign(actor.report, { stage, store, life: actor.sight }) })
    const sync = faceControls({ store, panel })
    const unsubscribe = store.subscribe((person) => {
      actor.ask(inRange(person))
      sync(person)
    })
    actor.ask(inRange(store.get()))

    return () => {
      unsubscribe()
      actor.dispose()
      clay?.dispose()
      sheet.hidden = false
      stage.controls.minDistance = near
    }
  },
}
