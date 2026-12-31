/** The color and the name behind the person, drawn in the scene exactly where the page has them, because hair needs a solid ground behind it. */
import type { Studio } from 'humanbuilder3d/three'
import { CanvasTexture, DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat, Vector4 } from 'three/webgpu'
import { screenUV, texture, uniform, vec2 } from 'three/tsl'
import { between, lightOf } from './tones.ts'

/** Steps from the ground to the name, for the edges of the letters. */
const STEPS = 33

/** Call what it returns when the colors or the name have changed on the page. A new size of the canvas is noticed here. */
export function createBackdrop(canvas: HTMLCanvasElement, { scene, renderer }: Studio): () => void {
  const light = new Uint16Array(STEPS * 4), ramp = new DataTexture(light, STEPS, 1, RGBAFormat, HalfFloatType)
  ramp.minFilter = ramp.magFilter = LinearFilter
  const sheet = document.createElement('canvas'), to = sheet.getContext('2d')!, place = uniform(new Vector4(0, 0, 1, 1))
  const letters = texture(new CanvasTexture(sheet)), root = getComputedStyle(document.documentElement)
  const at = screenUV.sub(place.xy).div(place.zw), share = letters.sample(at).a
  scene.backgroundNode = texture(ramp, vec2(share.mul((STEPS - 1) / STEPS).add(0.5 / STEPS), 0.5)).rgb

  const draw = () => {
    const { clientWidth: wide, clientHeight: tall } = canvas, svg = [...canvas.parentElement!.querySelectorAll<SVGSVGElement>('.lettering.still svg')].find((one) => getComputedStyle(one).display !== 'none')
    if (!wide || !tall || !svg) return
    // the letters stand in the middle of their box and at its top
    const { width, height } = svg.viewBox.baseVal, box = svg.getBoundingClientRect(), stage = canvas.getBoundingClientRect(), scale = Math.min(box.width / width, box.height / height)
    const left = box.left - stage.left + (box.width - width * scale) / 2, top = box.top - stage.top, sharp = Math.min(renderer.getPixelRatio(), 2 ** Math.round(Math.log2(4096 / wide)))
    // round letters go a little over the line, and what is empty around them goes on to the ends of the picture
    const pad = Math.ceil(height * scale * sharp * 0.05) + 1
    sheet.width = Math.ceil(width * scale * sharp) + 2 * pad
    sheet.height = Math.ceil(height * scale * sharp) + 2 * pad
    to.setTransform(scale * sharp, 0, 0, scale * sharp, pad, pad)
    for (const path of document.querySelectorAll<SVGPathElement>(`${svg.querySelector('use')!.getAttribute('href')} path`)) {
      const { e, f } = path.transform.baseVal.consolidate()!.matrix
      to.save()
      to.translate(e, f)
      to.fill(new Path2D(path.getAttribute('d')!))
      to.restore()
    }
    place.value.set((left - pad / sharp) / wide, (top - pad / sharp) / tall, sheet.width / sharp / wide, sheet.height / sharp / tall)
    // a texture cannot change its size, so there is another one
    const old = letters.value, next = new CanvasTexture(sheet)
    next.generateMipmaps = next.flipY = false
    next.minFilter = next.magFilter = LinearFilter
    letters.value = next
    old.dispose()
  }
  const paint = () => {
    const [field, ink] = ['--field', '--ink'].map((name) => root.getPropertyValue(name).trim())
    for (let i = 0; i < STEPS; i++) light.set([...lightOf(between(field, ink, i / (STEPS - 1))), 1].map(DataUtils.toHalfFloat), i * 4)
    ramp.needsUpdate = true
  }
  new ResizeObserver(draw).observe(canvas)
  const all = () => (paint(), draw())
  all()
  return all
}
