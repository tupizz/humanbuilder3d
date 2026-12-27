/** Puts hair on a head shown by itself, a moment after the head appears. */
import type * as THREE from 'three/webgpu'
import { lashesOn, type HairData } from '../../hair/build.ts'
import type { Head } from '../../head/head.ts'
import type { Person } from '../../person/person.ts'
import { hairObject, type HairObject } from '../../render/hair.ts'
import type { createLook } from '../face/look.ts'

/** The roots on the skin take the colour of the hair, greyed as far as the hair is. */
export function tintRoots(look: ReturnType<typeof createLook>, { colors, spec }: HairData) {
  look.skin.hair.value.setRGB(...(colors.head.map((c, k) => c + (colors.white[k] - c) * spec.grey) as [number, number, number]))
}

export function createWearer(look: ReturnType<typeof createLook>) {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  let hair: HairObject | undefined, wanted = '', blink = () => {}
  const off = () => {
    hair?.object.removeFromParent()
    hair?.dispose()
    hair = undefined
  }
  return {
    wear(group: THREE.Object3D, person: Person, { positions, indices, zone, landmarks, origin, eyes, lashes, shape }: Head) {
      off()
      blink = () => {}
      wanted = JSON.stringify(person)
      worker.onmessage = ({ data }: MessageEvent<{ person: Person; hair: HairData }>) => {
        if (JSON.stringify(data.person) !== wanted) return
        off()
        hair = hairObject(data.hair)
        tintRoots(look, data.hair)
        group.add(hair.object)
        blink()
      }
      worker.postMessage({ person, head: { positions, indices, zone, landmarks, origin, eyes, lashes, shape } })
    },
    /** The lashes learn to go with the lids, now or as soon as they are there. */
    blink(person: Person, poses: Head[], follow: (mesh: THREE.Mesh) => void) {
      blink = () => {
        const mesh = hair?.blink(poses.map((head) => lashesOn(person, head)))
        if (mesh) follow(mesh)
      }
      blink()
    },
    dispose() {
      off()
      worker.terminate()
    },
  }
}
