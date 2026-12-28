/** People in front of a camera, for the pictures and films of the site. site/media.ts tells it what to do. */
import { createPerson, createStudio, People, type Clothes, type Human, type PersonOptions } from 'humanbuilder3d/three'
import * as THREE from 'three/webgpu'
import { FIRST } from './home/first.ts'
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
    const { height } = createPerson(FIRST), human = await people.add(FIRST), { clientWidth: width, clientHeight: tall } = renderer.domElement
    studio.look([0, FRAME.at * height, 0], FRAME.shows * height, FRAME.side)
    await drawn()
    const at = (p: THREE.Vector3) => { p.project(camera); return [((p.x + 1) / 2) * width, ((1 - p.y) / 2) * tall] as const }
    let mesh: THREE.SkinnedMesh | undefined
    human.object.traverse((o) => { if (!mesh && o instanceof THREE.SkinnedMesh) mesh = o })
    const place = new THREE.Vector3(), bones = mesh!.skeleton.bones, lines: string[] = [], show = (n: number) => n.toFixed(1)
    for (const bone of bones) {
      const parent = bone.parent as THREE.Bone | null
      if (!parent?.isBone || !bones.includes(parent) || parent.name === bones[0].name) continue
      const [ax, ay] = at(parent.getWorldPosition(place)), [bx, by] = at(bone.getWorldPosition(place))
      if (Math.hypot(ax - bx, ay - by) > 1) lines.push(`M${show(ax)} ${show(ay)}L${show(bx)} ${show(by)}`)
    }
    return { width, height: tall, top: at(place.set(0, height, 0))[1], feet: at(place.set(0, 0, 0))[1], bones: lines.join(''), names: bones.map((b) => b.name).join(' ') }
  },
  async other(seed: number) {
    for (const human of people.humans.values()) people.remove(human)
    await people.add({ seed })
  },
  async stand(list: [PersonOptions, number, Clothes?][], [at, height, side]: [[number, number, number], number, number]) {
    for (const [who, x, clothes] of list) await people.add(who, { at: [x, 0, 0], clothes })
    studio.look(at, height, side)
  },
  async head(who: PersonOptions, side: number, height: number) {
    for (const human of people.humans.values()) people.remove(human)
    const human = await people.add(who)
    studio.look([0, human.person.height * 0.925, 0], height, side)
  },
  async film(name: string) { time = 0; await FILMS[name]() },
  async at(ms: number) { time = ms; await drawn() },
  /** Two pictures of the same on a dark and a light ground, into one without ground. */
  async cut(dark: string, light: string, quality: number) {
    const read = async (png: string) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob()), canvas = new OffscreenCanvas(image.width, image.height), to = canvas.getContext('2d')!
      to.drawImage(image, 0, 0)
      return to.getImageData(0, 0, image.width, image.height)
    }
    const [low, high] = [await read(dark), await read(light)], made = new ImageData(low.width, low.height), full = high.data[0] - low.data[0]
    for (let i = 0; i < made.data.length; i += 4) {
      const share = [0, 1, 2].reduce((sum, k) => sum + high.data[i + k] - low.data[i + k], 0) / 3 / full, alpha = Math.min(1, Math.max(0, 1 - share))
      for (let k = 0; k < 3; k++) made.data[i + k] = alpha ? low.data[i + k] / alpha : 0
      made.data[i + 3] = alpha * 255
    }
    const canvas = document.createElement('canvas')
    canvas.width = made.width
    canvas.height = made.height
    canvas.getContext('2d')!.putImageData(made, 0, 0)
    return canvas.toDataURL('image/webp', quality).split(',')[1]
  },
} })
