/** The page that gives people other colors where a page of somebody else may have them: in the studio of the library, which it draws picture by picture. Driven by tools/clothes/colors.ts. */
import * as THREE from 'three/webgpu'
import { createPerson } from '../../../src/index.ts'
import { People, type Human } from '../../../src/three/people.ts'
import { createStudio } from '../../../src/three/studio.ts'
import { ANA, backendOf, counted, PAIRS, picture, versionOf, type Pictures } from './look.ts'

const CROWD = 12

const stage = {
  ready: true,
  async play(how: 'studio' | 'swap') {
    // the studio draws when it is told, so what comes before its first picture is known, and every run is the same
    const held: FrameRequestCallback[] = []
    let time = 0
    window.requestAnimationFrame = (then) => held.push(then)
    const frame = () => { time += 1000 / 60; for (const then of held.splice(0)) then(time) }, frames = () => { for (let i = 0; i < 3; i++) frame() }
    const studio = await createStudio(document.querySelector('canvas')!, { forceWebGL: new URLSearchParams(location.search).has('gl') }), { renderer, scene, camera } = studio
    const people = await People.create({ renderer, camera }), out: Pictures = {}, counts = [counted(renderer)], humans: Human[] = []
    scene.add(people.object)
    const shot = async (name: string) => { renderer.render(scene, camera); counts.push(counted(renderer)); out[name] = await picture(renderer.domElement) }
    if (how === 'studio') {
      studio.look([0, 0.85, 0], 1.9)
      const ana = await people.add(ANA, { clothes: PAIRS[0] })
      await ana.ready
      const wears = async (pair: number) => { await people.change(ana, {}, PAIRS[pair]); versionOf(ANA.seed).fixed = 0 }
      await wears(1)
      // the page draws before the studio ever did
      await shot('first')
      frames()
      scene.rotation.y = 0.7
      scene.position.set(0.25, 0.1, -0.3)
      await wears(2)
      frames()
      await shot('moved')
      // things of the page that look like cloth and are none: without bones, not shown, in the scene and on the person
      const strange = () => { const mesh = new THREE.SkinnedMesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshStandardNodeMaterial({ color: 'lime' })); for (const name of ['rest', 'cut']) mesh.geometry.setAttribute(name, mesh.geometry.getAttribute('position')); mesh.visible = false; return mesh }
      scene.add(strange(), new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardNodeMaterial()))
      scene.children.at(-1)!.visible = false
      ana.object.add(strange())
      await wears(4)
      frames()
      await shot('hidden')
    } else {
      studio.look([0, 0.8, 0], 3.4)
      for (let i = 0; i < CROWD; i++) humans.push(await people.add(ANA, { at: [((i % 4) - 1.5) * 0.8 + (Math.floor(i / 4) - 1) * 0.25, 0, 0.7 - Math.floor(i / 4) * 0.8], clothes: PAIRS[i % PAIRS.length] }))
      frame()
      await shot('group')
      // somebody else in the middle of the front row, in the clothes that were there and then in others
      await people.change(humans[1], createPerson({ seed: 12 }))
      await people.change(humans[2], createPerson({ seed: 21 }), PAIRS[5])
      frames()
      await shot('swapped')
      await people.change(humans[1], {}, PAIRS[8])
      await people.change(humans[2], ANA_AGAIN)
      frames()
      await shot('again')
    }
    return { backend: backendOf(renderer), counts, pictures: out }
  },
}
const ANA_AGAIN = createPerson(ANA)
export type Studio = typeof stage
Object.assign(window, { colors: stage })
