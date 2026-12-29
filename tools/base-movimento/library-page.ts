/** One person made and told what to do by the library alone, picture by picture. `library.ts` opens this page and takes the pictures. */
import * as THREE from 'three/webgpu'
import type { Thing } from '../../src/motion/real/acting.ts'
import type { People as Engine } from '../../src/motion/real/people.ts'
import { createStudio, People, type Human, type PersonOptions } from '../../src/three/index.ts'

const SIDE = 78, FPS = 30
const WHO: PersonOptions[] = [{ seed: 1, sex: 'male', age: 30, height: 1.78, weight: 74 }, { seed: 12, sex: 'female', age: 25, height: 1.5, weight: 47 }, { seed: 3, sex: 'female', age: 68, height: 1.6, weight: 68 }, { seed: 14, sex: 'male', age: 45, height: 1.72, weight: 104 }, { seed: 8, sex: 'male', age: 75, height: 1.7, weight: 72 }, { seed: 21, sex: 'male', age: 35, height: 2, weight: 88 }, { seed: 5, sex: 'female', age: 75, height: 1.6, weight: 70 }]
type Script = { from: number; to: number; azimuth: number; does: [number, (h: Human) => void][]; /** kilograms of a box that is lifted, carried three steps and set down, seen from two sides */ box?: number; /** or something of this size, for the right hand alone */ hand?: Thing['size']; /** to the shoulder only after two steps with it before the belly */ later?: boolean; /** it goes on the right shoulder, and is seen from ahead, from that side and from behind */ shoulder?: boolean }
const DOES: Record<string, Script> = {
  walk: { from: 0.3, to: 7.5, azimuth: SIDE, does: [[0.8, (h) => h.do('walk')], [4.8, (h) => h.stop()]] },
  run: { from: 2.2, to: 8.6, azimuth: SIDE, does: [[0.3, (h) => h.do('walk')], [2.6, (h) => h.do('run')], [5.8, (h) => h.stop()]] },
  turn: { from: 0.3, to: 7, azimuth: 30, does: [[0.8, (h) => h.do('turn', { to: 1.57 })], [3.8, (h) => h.do('turn', { to: -1.2 })]] },
  crouch: { from: 0.3, to: 11, azimuth: SIDE, does: [[0.8, (h) => h.do('crouch')], [8, (h) => h.stop()]] },
  stairs: { from: 1.2, to: 15.5, azimuth: SIDE, does: [[0.3, (h) => h.do('walk')], [1.8, (h) => h.do('stairs', { direction: 'up', count: 4 })], [7, (h) => h.do('stairs', { direction: 'down', count: 4 })], [13.4, (h) => h.stop()]] },
  // the orders come when the one before is done, so there are no times here
  box: { from: 0, to: 40, azimuth: SIDE, does: [], box: 15 },
  'box-light': { from: 0, to: 40, azimuth: SIDE, does: [], box: 2 },
  'box-shoulder': { from: 0, to: 40, azimuth: 8, does: [], box: 15, shoulder: true },
  'box-shoulder-light': { from: 0, to: 40, azimuth: 8, does: [], box: 2, shoulder: true },
  // before the belly first, two steps, and to the shoulder from there
  'box-then-shoulder': { from: 0, to: 40, azimuth: 8, does: [], box: 15, shoulder: true, later: true },
  // and something light in one hand: a tin and a ball
  hand: { from: 0, to: 40, azimuth: 8, does: [], box: 2, hand: [0.08, 0.12, 0.08] },
  'hand-ball': { from: 0, to: 40, azimuth: 8, does: [], box: 0.1, hand: [0.07, 0.07, 0.07] },
}
/** older checkouts have no order of the library for a box: this is the engine behind the person */
const engine = (h: Human) => (h as unknown as { mind: { mover: { people: Engine } } }).mind.mover.people
/** on the shoulder the short and the old ones have no room for the large one */
const boxOf = (kg: number, small = false): Thing => ({ size: kg > 5 && !small ? [0.46, 0.34, 0.34] : [0.32, 0.24, 0.24], mass: kg, at: [0, 0, 0], yaw: 0, roll: 0 })
const cube = new THREE.BoxGeometry(1, 1, 1), ball = new THREE.SphereGeometry(0.5, 32, 20)
const card = new THREE.Mesh<THREE.BufferGeometry>(cube, new THREE.MeshStandardNodeMaterial({ color: 0xb08d62, roughness: 0.85 }))
card.castShadow = card.receiveShadow = true
let box: Thing | undefined, lies: number[] | undefined, does: Generator<void, void, void> | undefined
/** Waits half a second, asks for the box, walks three steps with it, sets it down and stands for a second. */
function* carries(h: Human, b: Thing, shoulder = false, hand = false, later = false): Generator<void, void, void> {
  const m = engine(h), wait = function* (s: number) { for (let i = 0; i < s * FPS; i++) yield }, until = function* (is: () => boolean) { for (let i = 0; i < 20 * FPS && !is(); i++) yield }
  yield* wait(0.5)
  const wish = m.asks(hand ? 'pick' : 'lift', b, shoulder && !later ? 'r' : undefined)
  yield* until(() => wish.state !== 'thinks')
  if (wish.state !== 'goes') throw wish.error
  lies = [...b.at]
  yield* until(() => b.at[1] > (hand ? 0.45 : 0.7))
  let high = 0
  if (hand) yield* until(() => !(m as unknown as { acting?: unknown }).acting)
  if (shoulder && !later) yield* until(() => (m as unknown as { source: { on?: number } }).source.on === undefined)
  yield* until(() => { const still = b.at[1] - high < 2e-4; high = b.at[1]; return still })
  yield* wait(0.4)
  m.command({ action: 'walk' })
  if (later) {
    yield* until(() => m.current.speed > 0.6)
    yield* wait(0.8)
    m.asks('lift', b, 'r')
    yield* until(() => { const { source } = m as unknown as { source: { lies?: unknown; laden?: boolean } }; return !!source.lies && !!source.laden })
    yield* wait(1)
    m.command({ action: 'walk' })
  }
  let steps = 0, was = { ...m.current.contact }
  yield* until(() => { const { contact } = m.current; for (const s of ['l', 'r'] as const) if (contact[s] && !was[s]) steps++; was = { ...contact }; return steps >= (shoulder || hand ? 4 : 2) })
  if (shoulder || hand) (m.command({ action: 'stop' }), yield* until(() => m.current.state === 'stand'), yield* wait(0.5))
  m.putDown()
  yield* until(() => b.at[1] < b.size[1] / 2 + 0.002)
  yield* until(() => m.current.state === 'stand' && m.current.world.position[4][1] > 0 && !(m as unknown as { acting?: unknown }).acting)
  yield* wait(1.2)
}
const canvas = document.querySelector('canvas')!
const { renderer, scene, camera, look } = await createStudio(canvas)
renderer.setAnimationLoop(null)
const people = await People.create({ renderer, camera })
scene.add(people.object)
// the film is about movement, not about waiting for files: everything is here before the first picture
const files = await import(/* @vite-ignore */ new URL('../../src/motion/files.ts', import.meta.url).href).catch(() => undefined) as { shared(): { bring(what: string): Promise<void> } } | undefined
for (const what of ['walk', 'stairs', 'crouch']) await files?.shared().bring(what)

const ground = new THREE.Group(), dark = new THREE.MeshStandardNodeMaterial({ color: 0x8d8a86, roughness: 0.9 }), light = new THREE.MeshStandardNodeMaterial({ color: 0x9f9c97, roughness: 0.9 })
people.object.add(ground)
const slab = (from: number, to: number, top: number, i: number) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.6, to - from), i % 2 ? dark : light)
  m.position.set(0, top - 0.3, (from + to) / 2)
  m.receiveShadow = true
  ground.add(m)
}
/** half metres of floor in two greys, and the steps the library says there are */
function lay(human: Human) {
  for (const o of ground.children.splice(0)) (o as THREE.Mesh).geometry.dispose()
  let z = -3, y = 0
  const floor = (to: number) => { while (z < to - 1e-6) { const next = Math.min(to, (Math.floor(z / 0.5 + 1e-6) + 1) * 0.5); slab(z, next, y, Math.round(z * 2 - 0.499)); z = next } }
  for (const f of human.stairs) {
    floor(f.at[2])
    for (let k = 0; k < f.count; k++) { y += f.riser; if (k < f.count - 1) { slab(z, z + f.tread, y, k); z += f.tread } }
  }
  floor(z + 40)
}

const pair = document.createElement('canvas'), ink = pair.getContext('2d')!
/** the picture that is there and those from the other sides beside it: half ahead, or from the shoulder with the box and from behind */
function both(others: number[]) {
  const { width: w, height: h } = canvas, n = 1 + others.length
  if (pair.width !== n * w || pair.height !== h) (pair.width = n * w), (pair.height = h)
  ink.drawImage(canvas, 0, 0)
  const { position, quaternion } = camera, was = [position.clone(), quaternion.clone()] as const, y = human!.person.height * 0.54, far = Math.hypot(position.x, position.z)
  others.forEach((turn, i) => {
    const a = (turn * Math.PI) / 180
    position.set(far * Math.sin(a), was[0].y, far * Math.cos(a))
    camera.lookAt(0, y, 0)
    renderer.render(scene, camera)
    ink.drawImage(canvas, (i + 1) * w, 0)
  })
  position.copy(was[0])
  quaternion.copy(was[1])
}

const turnOf = ({ turn, yaw, roll }: Thing) => (turn ? new THREE.Quaternion(...turn) : new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, roll, 'YXZ')))
let human: Human | undefined, script: Script, next = 0, frame = 0, eye = [0, 0], told = -1
Object.assign(window, {
  DOES: Object.keys(DOES), WHO: WHO.length,
  async begin(who: number, what: string) {
    if (human) people.remove(human)
    human = await people.add(WHO[who], { at: [0, 0, 0] })
    // how the clothes move is learnt after the body is made
    await new Promise((r) => setTimeout(r, 2500))
    ;[script, next, frame, told, eye] = [DOES[what], 0, 0, -1, [0, 0]]
    look([0, human.person.height * 0.54, 0], human.person.height * 1.32, script.azimuth)
    box = script.box ? boxOf(script.box, script.shoulder && who !== 0 && who !== 5) : undefined
    if (box && script.hand) Object.assign(box, { size: script.hand, round: what === 'hand-ball' })
    does = box && carries(human, box, script.shoulder, !!script.hand, script.later)
    card.geometry = box?.round ? ball : cube
    people.object.remove(card)
    if (box) { people.object.add(card); card.scale.set(...box.size) }
    return Math.round((script.to - script.from) * FPS)
  },
  /** Where the box will lie is known once somebody has made up their mind: this asks beforehand, so that it lies there from the first picture on. */
  where() {
    while (!lies && !does!.next().done) people.step(1 / FPS)
    return lies
  },
  forget: () => void (lies = undefined),
  /** the next pictures as JPEG, one after the other */
  async shots(count: number) {
    const out: string[] = []
    while (out.length < count && frame / FPS < script.to) {
      if (does?.next().done) { frame = Infinity; break }
      const t = frame++ / FPS
      while (next < script.does.length && script.does[next][0] <= t + 1e-9) script.does[next++][1](human!)
      // the body is drawn between the last two ticks, and the box has to be there too: a tick ahead it swallowed the fingers of whoever walks
      const before = { at: [0, 0, 0], turn: new THREE.Quaternion() }
      for (let i = 0; i < 60 / FPS; i++) { if (box) (before.at = [...box.at]), before.turn.copy(turnOf(box)); people.step(1 / 60) }
      if (human!.stairs.length !== told) { told = human!.stairs.length; lay(human!) }
      const [, y, z] = human!.at
      eye = [eye[0] + (z - eye[0]) * 0.35, eye[1] + (y - eye[1]) * 0.08]
      people.object.position.set(0, -eye[1], -eye[0])
      if (t < script.from) continue
      if (box) {
        const share = Math.min(1, (people as unknown as { owed: number }).owed * 60), at = box.at[1] <= 0 ? lies! : before.at[1] > 0 ? box.at.map((v, k) => before.at[k] + (v - before.at[k]) * share) : box.at
        card.position.set(at[0], at[1], at[2])
        card.quaternion.copy(before.at[1] > 0 ? before.turn.slerp(turnOf(box), share) : turnOf(box))
      }
      renderer.render(scene, camera)
      if (box) both(script.shoulder || script.hand ? [-78, -160] : [-32])
      const blob = await new Promise<Blob>((yes) => (box ? pair : canvas).toBlob((b) => yes(b!), 'image/jpeg', 0.92))
      out.push(btoa(new Uint8Array(await blob.arrayBuffer()).reduce((s, b) => s + String.fromCharCode(b), '')))
    }
    return out
  },
  READY: true,
})
