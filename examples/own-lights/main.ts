import { People, type Vec3 } from 'humanbuilder3d/three'
import * as THREE from 'three/webgpu'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

const canvas = document.querySelector('canvas')!
const renderer = new THREE.WebGPURenderer({ canvas, antialias: true })
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
await renderer.init()

const scene = new THREE.Scene()
scene.background = new THREE.Color('#d9d6d0')
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50)
camera.position.set(0, 1.4, 5)
const controls = new OrbitControls(camera, renderer.domElement)
controls.target.set(0, 0.9, 0)
controls.update()

const floor = new THREE.Mesh(
  new THREE.CircleGeometry(4, 48).rotateX(-Math.PI / 2),
  new THREE.MeshStandardNodeMaterial({ color: '#c9c4bb', roughness: 1 }),
)
floor.receiveShadow = true

const sun = new THREE.DirectionalLight('#fff', 3)
sun.position.set(2, 4, 3)
sun.castShadow = true
// a fine shadow, drawn only where the people are,
// and read a little off their skin
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, {
  left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 1, far: 10,
})
sun.shadow.normalBias = 0.02
scene.add(floor, sun, new THREE.HemisphereLight('#fff', '#8a8178', 1.5))

const resize = () => {
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', resize)
resize()

const people = await People.create({ renderer, camera })
scene.add(people.object)
renderer.setAnimationLoop((ms) => {
  people.update(ms)
  renderer.render(scene, camera)
})

const [ana, leo] = await Promise.all([
  people.add(
    { seed: 7, sex: 'female', height: 1.68, weight: 64 },
    { at: [-1.2, 0, 0] },
  ),
  people.add(
    { seed: 12, sex: 'male', height: 1.82, weight: 90 },
    { at: [0.8, 0, 0] },
  ),
])
ana.do('walk', { to: [-0.2, 0, 0.6] })
// the `at` of somebody is on the floor,
// so he looks as high above it as her eyes are
leo.look({
  get at(): Vec3 {
    return [ana.at[0], ana.person.height - 0.12, ana.at[2]]
  },
})
