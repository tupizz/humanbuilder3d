/** A person in a scene of somebody else, with the lamps and the shadows of three.js and nothing of the studio. Driven by tools/skin/shade.ts. */
import * as THREE from 'three/webgpu'
import { People } from '../../../src/three/people.ts'

const canvas = document.querySelector('canvas')!, renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL: new URLSearchParams(location.search).has('gl') })
await renderer.init()
renderer.setPixelRatio(devicePixelRatio)
renderer.setSize(innerWidth, innerHeight, false)
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.NeutralToneMapping
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(14, innerWidth / innerHeight, 0.1, 50), people = await People.create({ renderer, camera })
scene.background = new THREE.Color(0x6d7278)
scene.add(people.object, new THREE.HemisphereLight(0xdfe8f2, 0x6b5a48, 0.5))
const human = await people.add({ seed: 33, sex: 'female', age: 40, skin: { melanin: 0.35 }, hair: { type: 'straight', style: 'pixie' } })
await human.ready
people.step(0)

/** The same head under a sun with a shadow, under a spot and a point lamp with one, and under a sun without. */
async function own(): Promise<[string, string][]> {
  const out: [string, string][] = [], head = new THREE.Vector3(...human.at).setY(1.5)
  const lamps: [string, THREE.DirectionalLight | THREE.SpotLight | THREE.PointLight][] = [['sun', new THREE.DirectionalLight(0xffffff, 3)], ['spot', new THREE.SpotLight(0xffffff, 12, 0, 0.4, 0.3)], ['point', new THREE.PointLight(0xffffff, 12)], ['no shadow', new THREE.DirectionalLight(0xffffff, 3)]]
  camera.position.copy(head).add(new THREE.Vector3(0, 0, 1.6))
  camera.lookAt(head)
  for (const [name, lamp] of lamps) {
    lamp.position.copy(head).add(new THREE.Vector3(-1.6, 0.7, 1))
    if (!(lamp instanceof THREE.PointLight)) { lamp.target.position.copy(head); scene.add(lamp.target) }
    lamp.castShadow = name !== 'no shadow'
    if (lamp instanceof THREE.DirectionalLight) { const view = lamp.shadow.camera; view.left = view.bottom = -0.4; view.right = view.top = 0.4 }
    lamp.shadow.mapSize.set(2048, 2048)
    lamp.shadow.normalBias = 0.003
    scene.add(lamp)
    renderer.render(scene, camera)
    await new Promise((done) => requestAnimationFrame(done))
    renderer.render(scene, camera)
    out.push([name.replaceAll(' ', '-'), canvas.toDataURL()])
    lamp.removeFromParent()
  }
  return out
}
declare global { interface Window { own: typeof own; skin: Window['skin'] } }
Object.assign(window, { own, skin: { ready: true } })
