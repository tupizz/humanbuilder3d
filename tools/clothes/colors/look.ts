/** What both pages wear, count and show. */
import type { WebGPURenderer } from 'three/webgpu'
import type { Clothes } from '../../../src/three/people.ts'
import type { Figure, OnStage } from '../../../src/viewer/person/figure.ts'

/** ten shirts and ten pairs of trousers, no color twice */
export const PAIRS: Required<Pick<Clothes, 'shirt' | 'trousers'>>[] = [
  ['#7a2e2e', '#38445a'], ['#54677f', '#6e6252'], ['#2e7a4a', '#20242b'], ['#c4b69e', '#45464a'], ['navy', '#b9a77c'],
  ['#e0b23c', '#5b3a29'], ['white', '#1c3f5e'], ['black', '#8b8f94'], ['#d35f8d', '#3f4a2f'], ['#4b3a78', '#d9d4c7'],
].map(([shirt, trousers]) => ({ shirt, trousers }))
export const ANA = { seed: 7, sex: 'female', height: 1.68, weight: 64 } as const

/** Which version of the person of this seed who was made last is drawn. A new body starts in the nearest one and goes further by its size in the picture, while one that stays keeps the version it had: for a picture that shows colors, both have to be told. */
export const versionOf = (seed: number): Figure['level'] => (globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE[seed].level

/** What the browser was asked to compile, counted by the driver before three.js is there, and what was sent to the workers. */
interface Asked { shaders: number; pipelines: number; sent: number }
const { ASKED } = globalThis as unknown as { ASKED: Asked }
/** The pipelines that three.js holds. Cloth alone has both of the attributes that `counted` looks for. */
interface Held { caches: Map<string, { vertexProgram?: { code: string }; fragmentProgram?: { code: string } }> }

export function counted(renderer: WebGPURenderer) {
  const cloth = [...(renderer as unknown as { _pipelines: Held })._pipelines.caches.values()].filter(({ vertexProgram: v }) => v && /\bcut\b/.test(v.code) && /\brest\b/.test(v.code))
  return { programs: renderer.info.memory.programs, cloth: cloth.length, clothFragments: new Set(cloth.map((p) => p.fragmentProgram)).size, ...ASKED }
}
export type Count = ReturnType<typeof counted>

/** The pixels of a canvas that was drawn in this very task, four bytes each, from the left of the top row on. */
export async function picture(canvas: HTMLCanvasElement): Promise<{ width: number; height: number; rgba: string }> {
  const { width, height } = canvas, image = new Image()
  // a canvas of WebGPU copied straight onto another one is black where there is no graphics card
  image.src = canvas.toDataURL()
  await image.decode()
  const brush = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true })!
  brush.drawImage(image, 0, 0)
  const { data } = brush.getImageData(0, 0, width, height)
  let text = ''
  for (let i = 0; i < data.length; i += 32768) text += String.fromCharCode(...data.subarray(i, i + 32768))
  return { width, height, rgba: btoa(text) }
}
export type Pictures = Record<string, Awaited<ReturnType<typeof picture>>>
export const backendOf = (renderer: WebGPURenderer) => ((renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2')
