// The WebGLRenderer of 'three': what the library says to it, and the GLB of the proof drawn and walking in it.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { People } from 'humanbuilder3d/three'
const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('canvas')!, antialias: true }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.05, 50)
renderer.setSize(innerWidth, innerHeight, false); renderer.toneMapping = THREE.ACESFilmicToneMapping
const said = await People.create({ renderer: renderer as never }).then(() => 'accepted', (e: Error) => e.message)
scene.background = new THREE.Color(0xd8d5cf); scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(2, 4, 3); scene.add(sun, new THREE.GridHelper(6, 12, 0xaaa69e, 0xbdb9b1))
const file = await new GLTFLoader().loadAsync('/person.glb'), mixer = new THREE.AnimationMixer(file.scene)
file.scene.traverse((o) => (o.frustumCulled = false)); scene.add(file.scene)
mixer.clipAction(file.animations[0]).play()
const show = (t: number, eye: [number, number, number], at: [number, number, number]) => { mixer.setTime(t); camera.position.set(...eye); camera.lookAt(...at); renderer.render(scene, camera) }
Object.assign(window, { OLD: { said, show, length: file.animations[0].duration, problem: renderer.getContext().getError() } })
