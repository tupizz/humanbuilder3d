/** People in front of a camera, for the pictures and films of the site. site/media.ts tells it what to do. */
import { createPerson, createStudio, People, type Clothes, type Human, type PersonOptions } from 'humanbuilder3d/three'
import * as THREE from 'three/webgpu'
import { FIRST } from './home/first.ts'
import { bonesOf } from './bones.ts'
import { FRAME } from './home/scene.ts'

const studio = await createStudio(document.querySelector('canvas')!), { scene, camera, renderer } = studio
const people = await People.create({ renderer, camera })
scene.add(people.object)
let time: number | undefined, still = false, follow: Human | undefined
studio.onFrame((ms) => {
  if (still) return people.step(0)
  people.update(time ?? ms)
  if (follow) people.object.position.set(-follow.at[0], 0, -follow.at[2])
})
const drawn = () => new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next)))
const backdrop = scene.backgroundNode
/** A second of life, so that they look into the camera, and then no more: nobody blinks or shifts in a picture. */
const calm = () => {
  // nobody blinks in their first 0.6 s, so all eyes are open here
  for (let i = 0; i < 34; i++) people.step(1 / 60)
  still = true
}
/** The middle of all heads, wherever age and stance have put them. */
const heads = (): [number, number, number] => {
  const sum = new THREE.Vector3(), one = new THREE.Vector3()
  people.object.updateMatrixWorld(true)
  for (const human of people.humans.values()) {
    let head: THREE.Object3D | undefined
    human.object.traverse((o) => void (head ??= o instanceof THREE.SkinnedMesh ? o.skeleton.bones.find((b) => b.name === 'head') : undefined))
    if (head) sum.add(head.getWorldPosition(one))
  }
  return sum.divideScalar(people.humans.size).add(new THREE.Vector3(0, 0.05, 0.02)).toArray()
}
const FILMS: Record<string, () => Promise<void>> = {
  async walk() {
    follow = await people.add({ seed: 12, sex: 'male', height: 1.82, weight: 80, hair: { style: 'crop' } })
    follow.do('walk', { heading: 0 })
    studio.look([0, 0.95, 0], 2.15, 62)
    // the first steps are over when the film begins
    for (let i = 0; i < 240; i++) people.step(1 / 60)
  },
  async look() {
    const ana = await people.add({ seed: 52, sex: 'female', age: 30, hair: { style: 'pixie' } }), y = ana.person.height * 0.925
    studio.look([0, y, 0], 0.42, 12)
    const path = (t: number): [number, number, number] => [Math.sin(t * 1.05) * 1.2, y + Math.sin(t * 2.1) * 0.25, 1.4]
    const target = new THREE.Object3D()
    scene.add(target)
    ana.look(target)
    studio.onFrame(() => target.position.set(...path((time ?? 0) / 1000)))
  },
}
Object.assign(window, { STUDIO: {
  ground(level?: number) {
    scene.backgroundNode = level === undefined ? backdrop : null
    scene.background = level === undefined ? null : new THREE.Color().setScalar(level)
  },
  /** The person of the start as home/scene.ts frames them, and where their bones are in the picture. */
  async first() {
    still = true
    const { height } = createPerson(FIRST), human = await people.add(FIRST)
    studio.look([0, FRAME.at * height, 0], FRAME.shows * height, FRAME.side)
    await drawn()
    return bonesOf(human.object, camera, renderer.domElement)
  },
  async other(seed: number) {
    for (const human of people.humans.values()) people.remove(human)
    await people.add({ seed })
  },
  async stand(list: [PersonOptions, number, Clothes?][], [at, height, side]: [[number, number, number] | null, number, number]) {
    for (const [who, x, clothes] of list) await people.add(who, { at: [x, 0, 0], clothes })
    studio.look(at ?? heads(), height, side)
    calm()
    studio.look(at ?? heads(), height, side)
  },
  async head(who: PersonOptions, side: number, height: number) {
    for (const human of people.humans.values()) people.remove(human)
    await people.add(who)
    still = false
    // the eyes go to the camera, so it is there before they settle
    studio.look(heads(), height, side)
    calm()
    studio.look(heads(), height, side)
  },
  /** Whoever was made last by `head`, from the chest up or from the feet to the top. */
  view(whole: boolean) {
    const [human] = people.humans.values(), [x, y, z] = heads(), { height } = human.person
    studio.look(whole ? [0, height * 0.5, 0] : [x, y - 0.13, z], whole ? height * 1.14 : 0.68, 18)
  },
  async film(name: string) { time = 0; await FILMS[name]() },
  async at(ms: number) { time = ms; await drawn() },
  /** Two pictures of the same on a dark and a light ground, into one without ground. */
  async cut(dark: string, light: string) {
    const read = async (png: string) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob()), canvas = new OffscreenCanvas(image.width, image.height), to = canvas.getContext('2d')!
      to.drawImage(image, 0, 0)
      return to.getImageData(0, 0, image.width, image.height)
    }
    const [low, high] = [await read(dark), await read(light)], made = new ImageData(low.width, low.height), full = high.data[0] - low.data[0]
    for (let i = 0; i < made.data.length; i += 4) {
      const share = [0, 1, 2].reduce((sum, k) => sum + high.data[i + k] - low.data[i + k], 0) / 3 / full, alpha = Math.min(1, Math.max(0, (1 - share - 0.05) / 0.93))
      for (let k = 0; k < 3; k++) made.data[i + k] = alpha ? low.data[i + k] / alpha : 0
      made.data[i + 3] = alpha * 255
    }
    const canvas = document.createElement('canvas')
    canvas.width = made.width
    canvas.height = made.height
    canvas.getContext('2d')!.putImageData(made, 0, 0)
    return canvas.toDataURL('image/png').split(',')[1]
  },
} })
