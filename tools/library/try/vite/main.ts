import { createStudio, People } from 'humanbuilder3d/three'

const studio = await createStudio(document.querySelector('canvas')!, { forceWebGL: location.search.includes('webgl') })
const people = await People.create({ renderer: studio.renderer, camera: studio.camera })
studio.scene.add(people.object)
studio.onFrame((ms) => people.update(ms))
const ana = await people.add({ seed: 7, sex: 'female', height: 1.68, weight: 64, age: 34 })
Object.assign(window, { T: { ...studio, studio, people, human: ana } })
