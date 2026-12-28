/** One person made and told what to do by the library alone, picture by picture. `library.ts` opens this page and takes the pictures. */
import * as THREE from 'three/webgpu'
import { createStudio, People, type Human, type PersonOptions } from '../../src/three/index.ts'

const SIDE = 78, FPS = 30
const WHO: PersonOptions[] = [{ seed: 1, sex: 'male', age: 30, height: 1.78, weight: 74 }, { seed: 12, sex: 'female', age: 25, height: 1.5, weight: 47 }, { seed: 3, sex: 'female', age: 68, height: 1.6, weight: 68 }, { seed: 14, sex: 'male', age: 45, height: 1.72, weight: 104 }, { seed: 8, sex: 'male', age: 75, height: 1.7, weight: 72 }]
type Script = { from: number; to: number; azimuth: number; does: [number, (h: Human) => void][] }
const DOES: Record<string, Script> = {
  walk: { from: 0.3, to: 7.5, azimuth: SIDE, does: [[0.8, (h) => h.do('walk')], [4.8, (h) => h.stop()]] },
  run: { from: 2.2, to: 8.6, azimuth: SIDE, does: [[0.3, (h) => h.do('walk')], [2.6, (h) => h.do('run')], [5.8, (h) => h.stop()]] },
  turn: { from: 0.3, to: 7, azimuth: 30, does: [[0.8, (h) => h.do('turn', { to: 1.57 })], [3.8, (h) => h.do('turn', { to: -1.2 })]] },
  crouch: { from: 0.3, to: 6.5, azimuth: SIDE, does: [[0.8, (h) => h.do('crouch')], [3.6, (h) => h.stop()]] },
  stairs: { from: 1.2, to: 15.5, azimuth: SIDE, does: [[0.3, (h) => h.do('walk')], [1.8, (h) => h.do('stairs', { direction: 'up', count: 4 })], [7, (h) => h.do('stairs', { direction: 'down', count: 4 })], [13.4, (h) => h.stop()]] },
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
    return Math.round((script.to - script.from) * FPS)
  },
  /** the next pictures as JPEG, one after the other */
  async shots(count: number) {
    const out: string[] = []
    while (out.length < count && frame / FPS < script.to) {
      const t = frame++ / FPS
      while (next < script.does.length && script.does[next][0] <= t + 1e-9) script.does[next++][1](human!)
      people.step(1 / FPS)
      if (human!.stairs.length !== told) { told = human!.stairs.length; lay(human!) }
      const [, y, z] = human!.at
      eye = [eye[0] + (z - eye[0]) * 0.35, eye[1] + (y - eye[1]) * 0.08]
      people.object.position.set(0, -eye[1], -eye[0])
      if (t < script.from) continue
      renderer.render(scene, camera)
      const blob = await new Promise<Blob>((yes) => canvas.toBlob((b) => yes(b!), 'image/jpeg', 0.92))
      out.push(btoa(new Uint8Array(await blob.arrayBuffer()).reduce((s, b) => s + String.fromCharCode(b), '')))
    }
    return out
  },
  READY: true,
})
