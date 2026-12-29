/** Keeps a scene from working for nobody: it stands still while it is out of sight, and draws fewer pixels where the graphics card does not keep up. */
import type { Studio } from 'humanbuilder3d/three'

/** The browser itself stops in a hidden tab; this stops when the canvas has been scrolled away. */
export function restOutOfSight(canvas: HTMLCanvasElement, { renderer }: Studio): void {
  const draw = renderer.getAnimationLoop()
  new IntersectionObserver(([{ isIntersecting }]) => void renderer.setAnimationLoop(isIntersecting ? draw : null)).observe(canvas)
}

/** Under 45 pictures a second for a while: a fifth fewer pixels to each side, twice at most. Where that does not help, the processor is what is slow, and the picture gets its pixels back. */
export function fewerPixels({ renderer, onFrame }: Studio): void {
  const SLOW = 1000 / 45, COUNT = 60, full = renderer.getPixelRatio()
  let last = 0, wait = COUNT, before = 0, steps = 0, times: number[] = []
  const stop = onFrame((ms) => {
    const passed = ms - last
    last = ms
    // a pause, or what follows a change of size, says nothing about the graphics card
    if (passed > 250 || wait-- > 0) return
    if (times.push(passed) < COUNT) return
    const usual = times.sort((a, b) => a - b)[COUNT >> 1]
    times = []
    wait = COUNT / 2
    if (before && usual > before * 0.92) {
      renderer.setPixelRatio(full * 0.8 ** --steps)
      return stop()
    }
    before = 0
    if (usual < SLOW) return
    if (steps === 2) return stop()
    before = usual
    renderer.setPixelRatio(Math.max(1, full * 0.8 ** ++steps))
  })
}

/** Milliseconds after which nobody is kept waiting for a graphics card that does not answer. */
const PATIENT = 4000
/** Until the graphics card has drawn what it was sent: one that is behind is still busy with the first picture of the person while the page already counts new ones. */
export function drawn({ renderer }: Studio): Promise<void> {
  const { device, gl } = renderer.backend as unknown as { device?: GPUDevice; gl?: WebGL2RenderingContext }
  // reading one point waits for the picture
  if (!device) return Promise.resolve(gl?.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)))
  return Promise.race([device.queue.onSubmittedWorkDone(), new Promise<void>((late) => setTimeout(late, PATIENT))]).then(() => {})
}
