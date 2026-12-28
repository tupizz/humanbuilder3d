/** Compiles what somebody is drawn with, and sends all of it to the graphics card, before they are shown. */
import * as THREE from 'three/webgpu'

/** `scene` holds the lights they will stand in, and `camera` is the one that will draw them. `tell` gets the share that is done. */
export async function compiled(renderer: THREE.WebGPURenderer, object: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene, tell?: (share: number) => void): Promise<void> {
  const culled: THREE.Object3D[] = []
  // wherever the camera looks now, all of them is compiled
  object.traverse((part) => void (part.frustumCulled && culled.push(part)))
  for (const part of culled) part.frustumCulled = false
  try {
    await renderer.compileAsync(object, camera, scene, ({ loaded, total }: ProgressEvent) => tell?.(loaded / total))
  } finally {
    for (const part of culled) part.frustumCulled = true
  }
}

/** Until the graphics card has done all it was sent. */
export async function drawn(renderer: THREE.WebGPURenderer): Promise<void> {
  const { device, gl } = renderer.backend as unknown as { device?: GPUDevice; gl?: WebGL2RenderingContext }
  if (device) await device.queue.onSubmittedWorkDone()
  else gl?.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
}
