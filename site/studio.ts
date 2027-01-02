/** People in front of a camera, for the pictures and films of the site. site/media.ts tells it what to do. */
import { changePerson, clothesOf, createStudio, People, personOf, type Clothes, type Human, type Mood, type PersonOptions } from 'humanbuilder3d/three'
import * as THREE from 'three/webgpu'
import { screenUV, texture, uniform, vec2 } from 'three/tsl'
import { bonesOf } from './bones.ts'
import { CAST } from './home/cast.ts'
import { FRAME } from './home/portrait.ts'
import { meet, PICTURE } from './home/scene.ts'
import { between, lightOf, tonesOf } from './home/tones.ts'

const studio = await createStudio(document.querySelector('canvas')!), { scene, camera, renderer } = studio
// the studio stops at two pixels to one, and pictures are taken larger than they are shown
renderer.setPixelRatio(devicePixelRatio)
const people = await People.create({ renderer, camera })
scene.add(people.object)
let time: number | undefined, still = false
studio.onFrame((ms) => {
  if (still) return people.step(0)
  people.update(time ?? ms)
})
const drawn = () => new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next)))
const backdrop = scene.backgroundNode
/** A moment of life, so that they look into the camera, and then no more: nobody blinks or shifts in a picture. */
const calm = () => {
  const open = eyes()
  for (let i = 0; i < 34; i++) people.step(1 / 60)
  // nobody blinks by themselves in their first 0.6 s, and whoever changes their face may
  for (let i = 0; i < 120 && blinking(open); i++) people.step(1 / 60)
  still = true
  awake(open)
}
/** How far forward every eyeball lies. A blink draws it back, by up to 1.6 mm. */
const eyes = () => {
  const found: [ball: THREE.Object3D, z: number][] = []
  people.object.traverse((o) => { if (/^eye/.test(o.name)) found.push([o, o.position.z]) })
  return found
}
const blinking = (open: ReturnType<typeof eyes>) => open.some(([ball, z]) => z - ball.position.z > 0.0001)
/** Nobody is photographed with a lid on its way down. */
const awake = (open: ReturnType<typeof eyes>) => {
  if (!open.length) throw new Error('nobody here has eyes')
  if (blinking(open)) throw new Error('somebody blinks in this picture')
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
/** Where a bone of whoever stands here is. */
const boneAt = (name: string): THREE.Vector3 => {
  let found: THREE.Object3D | undefined
  people.object.updateMatrixWorld(true)
  people.object.traverse((o) => void (found ??= o instanceof THREE.SkinnedMesh ? o.skeleton.bones.find((b) => b.name === name) : undefined))
  if (!found) throw new Error(`nobody here has the bone ${name}`)
  return found.getWorldPosition(new THREE.Vector3())
}
let held: [number, number, number] | undefined
/** Behind everybody a flat color and a large word, as on the page. `moves` says how far the word has gone to the left, as a share of the picture; it comes back on the other side. */
function poster({ color, word: { width, height, inner }, tall, top }: Sign, moves = 0): (moved: number) => void {
  const { field, ink } = tonesOf(color), { clientWidth: wide, clientHeight: high } = renderer.domElement, sharp = moves ? 2 : renderer.getPixelRatio(), sheet = document.createElement('canvas'), to = sheet.getContext('2d')!
  const scale = Math.min((tall * high) / height, moves ? Infinity : (wide * 0.93) / width), gap = moves ? 0.45 * height * scale : wide - width * scale, period = width * scale + gap
  sheet.width = Math.round(period * sharp)
  sheet.height = high * sharp
  to.scale(sharp, sharp)
  to.translate(gap / 2, top * high)
  to.scale(scale, scale)
  const parsed = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${inner}</svg>`, 'image/svg+xml')
  for (const path of parsed.querySelectorAll('path')) {
    const [x, y] = path.getAttribute('transform')!.match(/-?\d+/g)!.map(Number)
    to.save()
    to.translate(x, y)
    to.fill(new Path2D(path.getAttribute('d')!))
    to.restore()
  }
  const map = new THREE.CanvasTexture(sheet), moved = uniform(0), light = new Uint16Array(33 * 4), ramp = new THREE.DataTexture(light, 33, 1, THREE.RGBAFormat, THREE.HalfFloatType)
  map.wrapS = THREE.RepeatWrapping
  map.generateMipmaps = map.flipY = false
  map.minFilter = ramp.minFilter = ramp.magFilter = THREE.LinearFilter
  for (let i = 0; i < 33; i++) light.set([...lightOf(between(field, ink, i / 32)), 1].map(THREE.DataUtils.toHalfFloat), i * 4)
  ramp.needsUpdate = true
  scene.backgroundNode = texture(ramp, vec2(texture(map, vec2(screenUV.x.mul(wide / period).add(moved), screenUV.y)).a.mul(32 / 33).add(0.5 / 33), 0.5)).rgb
  return (value) => void (moved.value = value)
}
export interface Sign { color: string; word: { width: number; height: number; inner: string }; /** height of the letters and where they begin, as shares of the picture */ tall: number; top: number }

/** Four people one behind the other, who stay where they are in the picture while the wall goes by. They all end a whole number of steps after `SECONDS`, so the film has no seam. */
const SECONDS = 6.6
const WALKERS: [PersonOptions, Clothes, x: number, z: number, strides: number][] = [
  [{ seed: 1047, sex: 'male', age: 23, height: 1.93, weight: 82, origins: { americas: 1, africa: 1 }, skin: { melanin: 0.5 }, hair: { style: 'curlytop', type: 'curly', color: 'black', loss: 'none', beard: 'none' } }, { shirt: '#d8433b', trousers: '#404a63' }, 1.75, 0.1, 6],
  [{ seed: 947, sex: 'female', age: 66, height: 1.58, weight: 66, origins: { europe: 1 }, skin: { melanin: 0.08 }, hair: { style: 'pixie', type: 'wavy', color: 'gray' } }, { shirt: '#2340d9', trousers: '#2d2c33' }, 0.6, -0.15, 6],
  [{ seed: 1007, sex: 'male', age: 45, height: 1.78, weight: 108, origins: { westAsia: 1 }, skin: { melanin: 0.38 }, hair: { style: 'quiff', type: 'straight', color: 'darkbrown', loss: 'none', beard: 'stubble' } }, { shirt: '#f4efe4', trousers: '#2f5d50' }, -0.6, 0.12, 6],
  [{ seed: 980, sex: 'female', age: 35, height: 1.74, weight: 84, origins: { africa: 1 }, skin: { melanin: 0.75 }, hair: { style: 'afro', type: 'coily', color: 'black' } }, { shirt: '#f08cc0', trousers: '#20304a' }, -1.75, -0.1, 6],
]
/** Seconds of one stride, from the moments at which the left foot passes the hip. */
function strideOf(human: Human): number {
  const bone = (name: string) => { let found: THREE.Object3D | undefined; human.object.traverse((o) => void (found ??= o instanceof THREE.SkinnedMesh ? o.skeleton.bones.find((b) => b.name === name) : undefined)); return found! }
  const foot = bone('foot_l'), hip = bone('pelvis'), at = new THREE.Vector3(), from = new THREE.Vector3(), passes: number[] = []
  let before = 0
  for (let i = 0; i < 480; i++) {
    people.step(1 / 60)
    human.object.updateMatrixWorld(true)
    const ahead = foot.getWorldPosition(at).x - hip.getWorldPosition(from).x
    if (i > 60 && before < 0 && ahead >= 0) passes.push((i - ahead / (ahead - before)) / 60)
    before = ahead
  }
  return (passes.at(-1)! - passes[0]) / (passes.length - 1)
}
const FILMS: Record<string, (sign: Sign) => Promise<void>> = {
  async walk(sign) {
    const wall = poster(sign, 1), slots: { human: Human; holder: THREE.Group; x: number }[] = []
    for (const [who, clothes, x, z, strides] of WALKERS) {
      const human = await people.add(who, { at: [0, 0, z], facing: Math.PI / 2, clothes }), holder = new THREE.Group()
      people.object.add(holder)
      holder.add(human.object)
      let speed = 1.3
      for (let i = 0; i < 6; i++) {
        human.do('walk', { heading: Math.PI / 2, speed })
        const off = strideOf(human) / (SECONDS / strides)
        if (Math.abs(off - 1) < 0.002) break
        speed *= off ** 1.6
      }
      console.log('walks', who.seed, speed.toFixed(3), strideOf(human).toFixed(3))
      slots.push({ human, holder, x })
    }
    studio.look([0, 0.93, 0], 2.3, 38)
    studio.onFrame(() => {
      for (const { human, holder, x } of slots) {
        holder.position.x = x - human.at[0]
        human.look({ at: [human.at[0] + 4, human.person.height * 0.93, 1.2] })
      }
      // the word goes round once in the film
      wall((time ?? 0) / 1000 / SECONDS)
    })
  },
  async look(sign) {
    poster(sign)
    const human = await people.add({ seed: 907, sex: 'female', age: 27, height: 1.7, weight: 62, origins: { africa: 1, europe: 1 }, skin: { melanin: 0.6 }, hair: { style: 'curlycrop', type: 'curly' } }, { clothes: { shirt: '#f4c93a', trousers: '#27324f' } }), y = human.person.height * 0.94
    studio.look([0, y - 0.06, 0], 0.72, 8)
    human.feel('smile', 0.5)
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.028, 48, 32), new THREE.MeshPhysicalNodeMaterial({ color: '#f4c93a', roughness: 0.35 }))
    scene.add(ball)
    human.look(ball)
    // to and fro over the head, once in six seconds
    studio.onFrame(() => { const a = Math.sin(((time ?? 0) / 6000) * 2 * Math.PI) * 1.35; ball.position.set(Math.sin(a) * 0.32, y - 0.02 + Math.cos(a) * 0.235, 0.16) })
  },
  async feel(sign) {
    poster(sign)
    const human = await people.add({ seed: 947, sex: 'female', age: 66, height: 1.58, weight: 66, origins: { europe: 1 }, skin: { melanin: 0.08 }, hair: { style: 'pixie', type: 'wavy', color: 'gray' } }, { clothes: { shirt: '#e8e2d4', trousers: '#2d2c33' } }), y = human.person.height * 0.94
    studio.look([0, y - 0.05, 0], 0.62, 10)
    human.look({ at: camera.position.toArray() })
    feels = human
  },
}
let feels: Human | undefined
/** What has to be ready before the picture of a moment is drawn. */
let before: ((seconds: number) => Promise<unknown> | void) | undefined
const smooth = (share: number) => { const p = Math.min(1, Math.max(0, share)); return p * p * (3 - 2 * p) }
/** The film of the README: three of the cast one after the other, `TURN` seconds each. One smiles and looks around, one changes height, weight and age, one walks. */
const TURN = 3.2
async function reel(signs: Sign[]): Promise<void> {
  const turns = await Promise.all(CAST.slice(0, 3).map(async (star, i) => {
    poster(signs[i])
    const wall = scene.backgroundNode, human = await people.add(personOf(star.character), { clothes: clothesOf(star.character), facing: 0 }), holder = new THREE.Group()
    people.object.add(holder)
    holder.add(human.object)
    await human.ready
    return { star, wall, human, holder }
  }))
  const [smiles, changes, walks] = turns, person = personOf(changes.star.character)
  smiles.human.feel('smile', 1)
  walks.human.do('walk', { heading: 0 })
  for (let i = 0; i < 150; i++) people.step(1 / 60)
  let at = -1
  before = async (seconds) => {
    const now = Math.min(2, Math.floor(seconds / TURN)), inside = seconds - now * TURN
    if (now !== at) {
      scene.backgroundNode = turns[now].wall
      turns.forEach(({ holder }, i) => (holder.visible = i === now))
      if (now === 0) studio.look([0, smiles.human.person.height - 0.5, 0], 1.3, 14)
      else studio.look([0, 0.98, 0], 2.3, now === 1 ? 14 : 24)
      at = now
    }
    if (now === 0) smiles.human.look({ at: inside < 1.3 ? camera.position.toArray() : inside < 2.2 ? [1.6, 1.5, 1.2] : [-1.4, 1.7, 1.2] })
    if (now === 1) {
      changes.human.look({ at: camera.position.toArray() })
      // small and light, then tall and heavy
      const way = smooth((inside - 0.5) / 2.1)
      await people.change(changes.human, changePerson(person, { height: 1.52 + 0.4 * way, weight: 52 + 66 * way }), clothesOf(changes.star.character))
    }
    if (now === 2) walks.human.look({ at: camera.position.toArray() })
    walks.holder.position.set(-walks.human.at[0], 0, -walks.human.at[2])
  }
}
Object.assign(window, { STUDIO: {
  async ground(level?: number) {
    scene.backgroundNode = level === undefined ? backdrop : null
    scene.background = level === undefined ? null : new THREE.Color().setScalar(level)
    await drawn()
  },
  /** Somebody of the cast as home/scene.ts frames them on the first screen, and where their bones are in the picture. */
  async star(at: number) {
    for (const human of people.humans.values()) people.remove(human)
    still = true
    const star = CAST[at], { height } = star.character.person, human = await people.add(personOf(star.character), { clothes: clothesOf(star.character) })
    studio.look([0, height * (1 - (0.5 - FRAME.crown) * FRAME.shows), FRAME.middle], FRAME.shows * height, FRAME.side)
    const open = eyes()
    meet(human, people, studio)
    awake(open)
    // the same camera, and a piece of its picture that is larger than the screen
    const { clientWidth: wide, clientHeight: tall } = renderer.domElement, window = tall / PICTURE.tall
    camera.aspect = wide / window
    camera.setViewOffset(wide, window, 0, -PICTURE.above * window, wide, tall)
    await drawn()
    return bonesOf(human.object, camera, renderer.domElement)
  },
  /** Their face in the row of the cast, with the mood they have. */
  async face(at: number) {
    for (const human of people.humans.values()) people.remove(human)
    still = true
    const { character } = CAST[at], human = await people.add(personOf(character), { clothes: clothesOf(character) })
    human.feel(character.mood!.name, character.mood!.strength)
    const view = () => { const [x, y, z] = heads(); studio.look([x, y - 0.09, z], 0.56, 14) }
    view()
    human.look({ at: camera.position.toArray() })
    // the mouth is fitted meanwhile
    await new Promise((next) => setTimeout(next, 2500))
    calm()
    view()
    await drawn()
  },
  /** Somebody of the cast in front of their own name and color. */
  async portrait(at: number, sign: Sign) {
    for (const human of people.humans.values()) people.remove(human)
    still = true
    poster(sign)
    const { character } = CAST[at], human = await people.add(personOf(character), { clothes: clothesOf(character) })
    human.feel(character.mood!.name, character.mood!.strength)
    studio.look([0, human.person.height - 0.42, 0], 1.25, 16)
    human.look({ at: camera.position.toArray() })
    // the mouth is fitted meanwhile
    await new Promise((next) => setTimeout(next, 2500))
    calm()
    await drawn()
  },
  async stand(list: [PersonOptions, number, Clothes?, number?, number?][], [at, height, side]: [[number, number, number] | null, number, number], mood?: [Mood, number]) {
    for (const human of people.humans.values()) people.remove(human)
    // time stands until all are here: whoever came first would blink by then
    still = true
    for (const [who, x, clothes, z = 0, y = 0] of list) await people.add(who, { at: [x, y, z], clothes })
    studio.look(at ?? heads(), height, side)
    if (mood) {
      for (const human of people.humans.values()) {
        human.feel(...mood)
        human.look({ at: camera.position.toArray() })
      }
      // the mouths are fitted meanwhile
      await new Promise((next) => setTimeout(next, 3000))
    }
    calm()
    studio.look(at ?? heads(), height, side)
  },
  /** One person alone, seen near one bone. With `hold` the camera stays where the last one had it. Answers how far down the picture each bone of `marks` is, from 0 to 1. */
  async part(who: PersonOptions, { bone, move, height, side, hold, marks = [] }: { bone: string; move: [number, number, number]; height: number; side: number; hold?: boolean; marks?: string[] }) {
    for (const human of people.humans.values()) people.remove(human)
    still = true
    await people.add(who)
    // the eyes go to the camera, so it is there before they settle
    studio.look([0, 1.5, 0], height, side)
    calm()
    const at = boneAt(bone)
    if (!hold || !held) held = [at.x + move[0], at.y + move[1], at.z + move[2]]
    studio.look(held, height, side)
    await drawn()
    return marks.map((name) => (1 - boneAt(name).project(camera).y) / 2)
  },
  /** From the middle of the picture outwards, where the clothes end in one row of it, at the air or at a bare arm: both from 0 to 1. */
  async ends(cutOut: string, row: number) {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${cutOut}`)).blob()), to = new OffscreenCanvas(image.width, image.height).getContext('2d')!
    to.drawImage(image, 0, 0)
    const { data } = to.getImageData(0, Math.round(row * image.height), image.width, 1), dressed = (x: number) => data[x * 4 + 3] > 128 && data[x * 4] < data[x * 4 + 1] * 1.15, end = (step: number) => { let x = image.width >> 1; while (x > 0 && x < image.width - 1 && dressed(x)) x += step; return x / image.width }
    return [end(-1), end(1)]
  },
  async film(name: string, sign: Sign) { time = 0; await FILMS[name](sign) },
  feel(mood: Mood, amount: number) { feels!.feel(mood, amount) },
  reel,
  async at(ms: number) { time = ms; await before?.(ms / 1000); await drawn() },
  /** Two pictures of the same on a dark and a light ground, into one without ground. What is almost nothing or almost everything becomes that with `few`, which leaves less to download. */
  async cut(dark: string, light: string, few = false) {
    const read = async (png: string) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob()), canvas = new OffscreenCanvas(image.width, image.height), to = canvas.getContext('2d')!
      to.drawImage(image, 0, 0)
      return to.getImageData(0, 0, image.width, image.height)
    }
    const [low, high] = [await read(dark), await read(light)], made = new ImageData(low.width, low.height), full = high.data[0] - low.data[0]
    for (let i = 0; i < made.data.length; i += 4) {
      const share = [0, 1, 2].reduce((sum, k) => sum + high.data[i + k] - low.data[i + k], 0) / 3 / full, alpha = Math.min(1, Math.max(0, (1 - share - (few ? 0.075 : 0.012)) / (few ? 0.85 : 0.97)))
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
