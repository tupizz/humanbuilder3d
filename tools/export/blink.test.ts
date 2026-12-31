import { beforeAll, expect, test } from 'vitest'
import { SkinnedMesh, Texture } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createCharacter, personOf } from '../../src/character/character.ts'
import { assets } from '../../src/export/data.ts'
import { exportGLB } from '../../src/export/index.ts'
import { buildWhole, lidMoves, type Whole } from '../../src/person/whole.ts'
import { lashesOn } from '../../src/hair/build.ts'

const sheet = createCharacter({ person: { seed: 1, age: 18, sex: 'female' } })
const person = personOf(sheet)
let whole: Whole, eyes: SkinnedMesh, lashes: SkinnedMesh
beforeAll(async () => {
  const { body, plan, base } = await assets()
  whole = buildWhole(body, base, plan, person)
  const { glb } = await exportGLB(sheet, { expressions: true, moves: [] })
  const loader = new GLTFLoader()
  loader.register(() => ({ name: 'geometryOnly', loadTexture: async () => new Texture() }))
  const { scene } = await loader.parseAsync(glb.buffer, '')
  scene.getObjectByName('face')!.traverse(mesh => {
    if (!(mesh instanceof SkinnedMesh) || Array.isArray(mesh.material)) return
    if (mesh.material.name === 'Eyes') eyes = mesh
    if (mesh.material.name === 'Hair') lashes = mesh
  })
}, 60_000)

const blink = (mesh: SkinnedMesh, left: boolean) =>
  mesh.geometry.morphAttributes.position![mesh.morphTargetDictionary![left ? 'eyeBlinkLeft' : 'eyeBlinkRight']]

test('each blink turns the lashes down to the closed pose on the page', async () => {
  const { base, plan } = await assets()
  const rest = lashesOn(person, whole.head), closed = lidMoves(base, plan, person, whole).lashes[0]
  // The exporter keeps vertices in order of first use and discards invisible ribbons.
  const used = [...new Set(rest.indices)].slice(0, lashes.geometry.attributes.position.count)
  expect(used.length).toBeGreaterThan(100)
  for (const left of [true, false]) {
    const delta = blink(lashes, left)
    let worst = 0
    used.forEach((v, i) => {
      const sameEye = (rest.positions[3 * v] > 0) === left
      for (let k = 0; k < 3; k++) {
        const p = v * 3 + k, wanted = sameEye ? closed.positions[p] - rest.positions[p] : 0
        worst = Math.max(worst, Math.abs(delta.getComponent(i, k) - wanted))
      }
    })
    expect(worst * 1000, 'maximum error in mm').toBeLessThan(0.011)
  }
})

test('a partial blink draws only its own eyeball back behind the lid', () => {
  const position = eyes.geometry.attributes.position
  for (const left of [true, false]) {
    const delta = blink(eyes, left)
    for (const shut of [0.5, 0.75]) {
      let worst = 0
      for (let v = 0; v < position.count; v++) {
        const retreat = (position.getX(v) > 0) === left ? 1.6 * whole.size * shut : 0
        worst = Math.max(worst, Math.abs(1000 * delta.getZ(v) * shut + retreat))
      }
      expect(worst, 'maximum depth error in mm').toBeLessThan(0.001)
    }
  }
})
