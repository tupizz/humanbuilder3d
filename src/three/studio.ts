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
  /** Points the camera at a place and shows this many meters of the world from top to bottom. */
  look(at: readonly [number, number, number], height: number, degrees?: number): void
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
    look(at, height, degrees) {
      stage.reframe()
      stage.look([...at], height, degrees)
    },
    dispose() {
      renderer.setAnimationLoop(null)
      controls.dispose()
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return
        o.geometry.dispose()
        for (const m of [o.material].flat() as THREE.Material[]) m.dispose()
      })
      scene.environment?.dispose()
      renderer.dispose()
    },
  }
}
