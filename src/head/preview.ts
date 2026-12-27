// node src/head/preview.ts <what> : clay pictures of heads, straight from Node.
import { mkdirSync } from 'node:fs'
import { buildHeadScene, type HeadScene } from './scene.ts'
import { renderClay, sheet, writePng, type ClayMesh, type View } from './clay.ts'
import type { HeadPerson } from './shape.ts'

mkdirSync('out', { recursive: true })
export const person = (seed: number, sex: number, age = 28, fat = sex ? 0.19 : 0.28): HeadPerson => ({ seed, sex, age, fat })

const what = process.argv[2] ?? 'quick'
// Clay with the eyes told apart, so that the gaze reads.
export const clayMeshes = ({ head, parts }: HeadScene): ClayMesh[] => [
  head,
  ...Object.entries(parts).filter(([n]) => n !== 'cornea').map(([n, p]) => ({
    ...p,
    color: (n === 'sclera' ? [0.55, 0.52, 0.5] : n === 'iris' ? [0.2, 0.17, 0.15] : n === 'pupil' ? [0.03, 0.03, 0.03]
      : n === 'brows' || n === 'lashes' ? [0.2, 0.17, 0.15] : [0.46, 0.42, 0.39]) as [number, number, number],
  })),
]

const views = ({ head }: HeadScene): Record<string, View> => {
  const c: [number, number, number] = [0, head.origin[1] - 0.005, head.origin[2]]
  return {
    front: { target: c, height: 0.31, yaw: 0 },
    three: { target: c, height: 0.31, yaw: 38 },
    profile: { target: c, height: 0.31, yaw: 90 },
    back: { target: c, height: 0.31, yaw: 150 },
  }
}

if (what === 'quick') {
  const images = []
  for (const p of [person(1, 1), person(2, 0)]) {
    const scene = buildHeadScene(p)
    for (const view of Object.values(views(scene))) images.push(renderClay(clayMeshes(scene), view, 450, 560))
  }
  writePng('out/quick.png', sheet(images, 4))
}
if (what === 'close') {
  const images = []
  for (const p of [person(1, 1), person(2, 0)]) {
    const scene = buildHeadScene(p)
    const at = (n: string) => scene.head.landmarks[n]
    const meshes = clayMeshes(scene)
    images.push(renderClay(meshes, { target: at('en'), height: 0.065, yaw: 0 }, 500, 420))
    images.push(renderClay(meshes, { target: at('sn'), height: 0.1, yaw: 0 }, 500, 420))
    images.push(renderClay(meshes, { target: at('sn'), height: 0.1, yaw: 45 }, 500, 420))
    images.push(renderClay(meshes, { target: at('t'), height: 0.09, yaw: 90 }, 500, 420))
  }
  writePng('out/close.png', sheet(images, 4))
}
if (what === 'check') {
  const images = []
  for (const p of [person(1, 1), person(2, 0)]) {
    const scene = buildHeadScene(p)
    const meshes = clayMeshes(scene)
    const h = scene.head
    const c: [number, number, number] = [0, h.origin[1] - 0.085, h.origin[2]]
    images.push(renderClay(meshes, { target: c, height: 0.14, yaw: 0 }, 500, 420))
    images.push(renderClay(meshes, { target: h.landmarks.t, height: 0.11, yaw: 150 }, 500, 420))
    images.push(renderClay(meshes, { target: h.landmarks.sn, height: 0.07, yaw: 25, pitch: -25 }, 500, 420))
    images.push(renderClay(meshes, { target: h.landmarks.n, height: 0.34, yaw: 0, pitch: 20 }, 500, 420))
  }
  writePng('out/check.png', sheet(images, 4))
}
