// npm run preview -- --subject src/head/subject.ts [--focus eye|nose|mouth|ear|neck] [--mode edges]
import type { Subject } from '../../tools/preview/subject.ts'
import type { PreviewMesh } from '../../tools/preview/raster.ts'
import type { Person } from '../person/person.ts'
import type { V3 } from './math.ts'
import { buildHeadScene, type HeadScene } from './scene.ts'
import { Region } from './cage.ts'

const clay: V3 = [0.5, 0.47, 0.44]
const tints: Record<string, V3> = {
  sclera: [0.6, 0.57, 0.55], iris: [0.16, 0.12, 0.1], pupil: [0.01, 0.01, 0.01],
  brows: [0.16, 0.13, 0.11], lashes: [0.1, 0.08, 0.07],
}

const paint = (count: number, c: V3) => new Float32Array(Array.from({ length: count }, () => c).flat())

// bare: form only, without the hair of brows and lashes or any painted colour, to judge and compare shape.
export function clayMeshes({ head, parts }: HeadScene, bare = false): PreviewMesh[] {
  // The hollows of nose and mouth get no light; darken them as a renderer's occlusion would.
  const skin = paint(head.zone.length, clay)
  head.zone.forEach((z, i) => {
    if (z === Region.nostril) skin.set([0.09, 0.07, 0.065], i * 3)
    if (z === Region.mouth) skin.set([0.12, 0.08, 0.07], i * 3)
  })
  const meshes = [{ positions: head.positions, indices: head.indices, colors: skin, edges: head.flow }, ...Object.entries(parts)
    .filter(([name]) => name !== 'cornea' && name !== 'tear' && !(bare && (name === 'brows' || name === 'lashes')))
    .map(([name, p]) => ({ ...p, colors: paint(p.positions.length / 3, (bare ? undefined : tints[name]) ?? (bare && (name === 'iris' || name === 'pupil') ? [0.2, 0.19, 0.18] : clay)) }))]
  return meshes
}

export function frameHead({ head }: HeadScene, focus?: string): { target: V3; span: number } {
  const l = head.landmarks
  if (focus === 'eye') return { target: [(l.en[0] + l.ex[0]) / 2, l.en[1], l.en[2]], span: 0.05 }
  if (focus === 'nose') return { target: [0, l.sn[1] + 0.012, l.sn[2]], span: 0.075 }
  if (focus === 'mouth') return { target: l.sto, span: 0.075 }
  if (focus === 'ear') return { target: [l.t[0], l.t[1], l.t[2] - 0.012], span: 0.085 }
  if (focus === 'mid') return { target: [0, l.sn[1] + 0.006, head.origin[2] + 0.07], span: 0.135 }
  if (focus === 'neck') return { target: [0, l.gn[1], head.origin[2]], span: 0.22 }
  return { target: [0, head.origin[1] - 0.012, head.origin[2]], span: 0.33 }
}

const subject: Subject = (person: Person, { focus }) => {
  const scene = buildHeadScene(person)
  return { meshes: clayMeshes(scene), frame: frameHead(scene, focus) }
}
export default subject
