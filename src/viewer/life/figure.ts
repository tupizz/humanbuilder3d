/**
 * The only place where the page meets a body and a head: a person in, something to pose out.
 * A new body or head slips in here and in the worker it calls.
 */
import * as THREE from 'three/webgpu'
import { correctiveWeights } from '../../body/correctives.ts'
import type { Pose } from '../../body/pose.ts'
import type { Frame } from '../../motion/mover.ts'
import type { JoinedPerson } from '../../person/join.ts'
import { measure } from '../../person/measure.ts'
import type { Person } from '../../person/person.ts'
import { createRng } from '../../person/rng.ts'
import { bodyMesh } from '../../render/bodyMesh.ts'

export interface Figure {
  object: THREE.Group
  /** the pose between two ticks, `share` of the way from the first to the second */
  pose(before: Frame, now: Frame, share: number): void
  dispose(): void
}

interface Built { person: Person; joined: JoinedPerson; cloth: Uint8Array }

const SKINS = [0xe0b394, 0xc18e6d, 0x8a5a3e, 0xd2a07e, 0x5f3c2a, 0xb27c5a]
const CLOTHS = [0x6b2f3a, 0x27384f, 0x3f5a47, 0x8a6a3b, 0x4a3d5c, 0x2f3133]

/** Bodies built off the main thread, one after the other. `folds` false leaves out the corrections of deep bends. */
export function builder(folds: boolean) {
  const worker = new Worker(new URL('../move/worker.ts', import.meta.url), { type: 'module' })
  const waiting: ((built: Built) => void)[] = []
  worker.onmessage = ({ data }: MessageEvent<Built>) => waiting.shift()!(data)
  return {
    async build(person: Person, colours: { skin: number; cloth: number }): Promise<Figure> {
      const { joined, cloth } = await new Promise<Built>((done) => {
        waiting.push(done)
        worker.postMessage(person)
      })
      return figure(folds ? joined : { ...joined, morphs: {} }, cloth, person, colours)
    },
    dispose: () => worker.terminate(),
  }
}

/** Skins and cloths for a group: nobody wears what another wears. */
export function wardrobe(number: number, count: number) {
  const rng = createRng(number, 'wardrobe')
  const skin = number === 0 ? 0 : Math.floor(rng.next() * SKINS.length), cloth = number === 0 ? 0 : Math.floor(rng.next() * CLOTHS.length)
  return Array.from({ length: count }, (_, i) => ({ skin: SKINS[(skin + i) % SKINS.length], cloth: CLOTHS[(cloth + i) % CLOTHS.length] }))
}

function figure(joined: JoinedPerson, cloth: Uint8Array, person: Person, colours: { skin: number; cloth: number }): Figure {
  const mesh = bodyMesh(joined, cloth, measure(person))
  mesh.object.traverse((o) => {
    if (!(o instanceof THREE.SkinnedMesh)) return
    const [bare, worn] = o.material as THREE.MeshStandardNodeMaterial[]
    bare.color.set(colours.skin)
    worn.color.set(colours.cloth)
  })
  const between: Pose = { rotations: [], translation: [0, 0, 0] }
  return {
    object: mesh.object,
    pose(before, now, share) {
      const a = before.pose, b = now.pose
      b.rotations.forEach((q, i) => {
        const p = a.rotations[i], out = (between.rotations[i] ??= [0, 0, 0, 1])
        const same = p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3] < 0 ? -1 : 1
        let size = 0
        for (let k = 0; k < 4; k++) size += (out[k] = p[k] * same * (1 - share) + q[k] * share) ** 2
        for (let k = 0; k < 4; k++) out[k] /= Math.sqrt(size)
      })
      for (let k = 0; k < 3; k++) between.translation[k] = a.translation[k] * (1 - share) + b.translation[k] * share
      mesh.pose(between, 0, correctiveWeights(now.angles))
    },
    dispose: mesh.dispose,
  }
}
