/** The picture that stands before the stage while nobody is there yet: the first person of the page, then the last moment of the tab that was left. */
import type { Stage } from '../../render/stage.ts'

export interface Curtain {
  /** keeps what is on the stage in sight while it is emptied */
  hold(): void
  /** somebody new is there: the picture goes once they are drawn below it */
  lift(): void
}

/** `seen` is told each time that the stage shows somebody again */
export function createCurtain(stage: Stage, seen: () => void): Curtain {
  const { renderer, scene, camera } = stage, canvas = renderer.domElement
  let picture: HTMLElement | null = document.querySelector('#poster'), empty = true, stop: (() => void) | undefined, order = 0
  const fade = () => {
    const gone = picture
    picture = null
    empty = false
    gone?.classList.add('gone')
    gone?.addEventListener('transitionend', () => gone.remove())
    seen()
  }
  return {
    hold() {
      order++
      stop?.()
      stop = undefined
      // nobody came since the last one
      if (empty) return
      empty = true
      const held = document.createElement('canvas')
      held.className = 'held'
      held.width = canvas.width
      held.height = canvas.height
      // a canvas can be copied only right after it was drawn
      renderer.render(scene, camera)
      held.getContext('2d')!.drawImage(canvas, 0, 0)
      canvas.after(held)
      picture = held
    },
    lift() {
      if (!empty || stop) return
      const mine = order, { device, gl } = renderer.backend as unknown as { device?: GPUDevice; gl?: WebGL2RenderingContext }
      let frames = 0
      const end = (stop = stage.onFrame(() => {
        if (++frames < 3) return
        end()
        // a slow graphics card is seconds behind the frames it is sent
        if (device) return void device.queue.onSubmittedWorkDone().then(() => mine === order && fade())
        gl!.readPixels(0, 0, 1, 1, gl!.RGBA, gl!.UNSIGNED_BYTE, new Uint8Array(4))
        fade()
      }))
    },
  }
}
