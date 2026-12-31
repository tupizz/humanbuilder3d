import { createStudio, People } from 'humanbuilder3d/three'

// a renderer, a camera, a floor and good light, all in one
const studio = await createStudio(document.querySelector('canvas')!)
const people = await People.create({
  renderer: studio.renderer,
  camera: studio.camera,
})
studio.scene.add(people.object)
studio.onFrame((ms) => people.update(ms))
// close enough to see her smile: whoever is less than 560 pixels tall rests their face
studio.look([0.4, 1.15, 0.2], 1.3)

const ana = await people.add(
  { seed: 7, sex: 'female', height: 1.68, weight: 64 },
  { at: [-0.8, 0, -0.5] },
)
ana.do('walk', { to: [0.4, 0, 0.2] })
ana.feel('smile', 0.6)
