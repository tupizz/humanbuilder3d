/** Where the window lies in the eyes of somebody in a picture, read from its pixels. */
import * as THREE from 'three/webgpu'

export interface Irises {
  /** how far the window lies to the right of the middle of the iris, as a share of the iris: the right eye of the person first, and nothing where there is no window */
  window: (number | undefined)[]
  /** the brightest and the mean tone of the left and the right half of each iris in the picture, out of 765 */
  peaks: number[][]
  means: number[][]
  /** how much lighter their left side of the nose is than the right one, -1 to 1 */
  nose: number
}

/** `data` is the picture that `camera` took, `meter` how many of its pixels a meter has at the face, and `white` from which tone on a dark iris is the window. */
export async function irises(data: string, object: THREE.Object3D, camera: THREE.Camera, meter: number, white = 540): Promise<Irises> {
  const picture = new Image()
  picture.src = data
  await picture.decode()
  const { width, height } = picture, to = new OffscreenCanvas(width, height).getContext('2d')!
  to.drawImage(picture, 0, 0)
  const seen = to.getImageData(0, 0, width, height).data, places: THREE.Vector3[] = []
  object.traverse((o) => { if (/^eye\d$/.test(o.name) && o.userData.part === 'cornea') places.push(o.getWorldPosition(new THREE.Vector3()).project(camera)) })
  const on = ({ x, y }: THREE.Vector3) => [((x + 1) / 2) * width, ((1 - y) / 2) * height], tone = (x: number, y: number) => { const i = (Math.round(y) * width + Math.round(x)) * 4; return seen[i] + seen[i + 1] + seen[i + 2] }
  const wide = 0.006 * meter, eyes = places.map(on).sort((a, b) => a[0] - b[0]).map(([x, y]) => {
    const most = [0, 0], light = [0, 0], many = [0, 0]
    let sum = 0, all = 0
    for (let j = -wide; j <= wide; j++) for (let i = -wide; i <= wide; i++) {
      const far = Math.hypot(i, j) / wide, t = tone(x + i, y + j), half = +(i > 0)
      if (far < 1 && t > white) (sum += i), all++
      if (far < 0.8) (most[half] = Math.max(most[half], t)), (light[half] += t), many[half]++
    }
    return { window: all > 12 ? sum / all / wide : undefined, peaks: most, means: light.map((l, k) => l / many[k]) }
  })
  const [x, y] = on(places[0].clone().add(places[1]).multiplyScalar(0.5)), beside = (side: number) => { let sum = 0; for (let j = 0; j < 20; j++) for (let i = 0; i < 6; i++) sum += tone(x + side * (0.011 + i * 0.001) * meter, y + (0.016 + j * 0.001) * meter); return sum }
  const [right, left] = [beside(-1), beside(1)]
  return { window: eyes.map((e) => e.window), peaks: eyes.map((e) => e.peaks), means: eyes.map((e) => e.means), nose: (left - right) / (left + right) }
}
