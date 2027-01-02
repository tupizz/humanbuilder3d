/** A renderer, a camera, a floor and the light that skin, hair and cloth were made under, for a page that has no scene of its own. */
import * as THREE from 'three/webgpu'
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createStage } from '../render/stage.ts'

export interface StudioOptions {
  /** Uses WebGL 2 even where WebGPU is there. */
  forceWebGL?: boolean
}
export interface Studio {
  renderer: THREE.WebGPURenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  controls: OrbitControls
  /** Calls `update` before every picture with the time in milliseconds, and returns what takes it out again. */
  onFrame(update: (ms: number) => void): () => void
  /** Points the camera at a place and shows this many meters of the world from top to bottom. The minimum width defaults to half the height. Once the visitor has touched the camera, `look` keeps their angle and ignores the degrees. */
  look(at: readonly [number, number, number], height: number, degrees?: number, width?: number): void
  /** Moves the target and fits the new height and minimum width in meters. The minimum width defaults to half the height. Keeps the lens, lights, orbit and zoom. Where the picture is or was of a head, under 0.8 m, its shadow comes to reach as far as the new one. Before the first `look` there are none to keep, and it frames the picture as `look` does. Set `moving` during a transition to keep the previous zoom limit and shadow, and make one last call without it: only that call fits both to the new picture. */
  follow(at: readonly [number, number, number], height: number, width?: number, moving?: boolean): void
  /** Stops drawing and gives back what the studio made. People and whatever else you added are yours to dispose of, before this. */
  dispose(): void
}

/** Fills a canvas with a lit studio and starts drawing. The size follows the canvas on the page. */
export async function createStudio(canvas: HTMLCanvasElement, { forceWebGL }: StudioOptions = {}): Promise<Studio> {
  if (!(canvas instanceof HTMLCanvasElement)) throw new TypeError("createStudio needs a canvas of the page, for example document.querySelector('canvas').")
  const stage = await createStage(canvas, { forceWebGL }), { renderer, scene, camera, controls } = stage
  if (!canvas.clientWidth || !canvas.clientHeight) console.warn(`humanbuilder3d: the canvas is ${canvas.clientWidth} by ${canvas.clientHeight} pixels on the page, so nothing shows yet. Give it a size in CSS, for example canvas { display: block; width: 100%; height: 100vh }. The studio fills it as soon as it has one.`)
  return {
    renderer, scene, camera, controls,
    onFrame: (update) => stage.onFrame((time) => update(time * 1000)),
    look(at, height, degrees, width) {
      stage.reframe()
      stage.look([...at], height, degrees, width)
    },
    follow: stage.follow,
    dispose: () => stage.dispose(),
  }
}
