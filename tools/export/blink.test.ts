import { beforeAll, expect, test } from 'vitest'
import { DoubleSide, Raycaster, SkinnedMesh, Texture, Vector3 } from 'three'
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
  scene.updateMatrixWorld(true)
  scene.getObjectByName('face')!.traverse(mesh => {
    if (!(mesh instanceof SkinnedMesh) || Array.isArray(mesh.material)) return
    if (mesh.material.name === 'Eyes') eyes = mesh
    if (mesh.material.name === 'Hair' || mesh.material.name === 'Lashes') lashes = mesh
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

test('a frontal ray reaches the backs of the upper lashes on both closed eyes', () => {
  const closed = lashes.clone(), rest = lashesOn(person, whole.head), index = closed.geometry.index!
  for (const name of ['eyeBlinkLeft', 'eyeBlinkRight']) {
    closed.morphTargetInfluences![closed.morphTargetDictionary![name]] = 1
  }
  const points = Array.from({ length: closed.geometry.attributes.position.count }, (_, i) =>
    closed.getVertexPosition(i, new Vector3()).applyMatrix4(closed.matrixWorld))
  // Triangle order is preserved. Even lid numbers mark the upper lashes.
  for (const lid of [0, 2]) {
    let largest = 0, face = -1
    const centre = new Vector3()
    for (let i = 0; i < index.count; i += 3) {
      if (rest.edge![2 * rest.indices[i]] !== lid) continue
      const a = points[index.getX(i)], b = points[index.getX(i + 1)], c = points[index.getX(i + 2)]
      const back = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y)
      if (back <= largest) continue
      largest = back
      face = i / 3
      centre.copy(a).add(b).add(c).divideScalar(3)
    }
    expect(face, 'upper lid with a back-facing ribbon').toBeGreaterThanOrEqual(0)
    centre.z += 0.1
    const ray = new Raycaster(centre, new Vector3(0, 0, -1))
    const hits = ray.intersectObject(closed, false)
    expect(hits.some(hit => hit.faceIndex === face), 'the loaded material culled the upper lash').toBe(true)
  }
  expect(closed.material).toMatchObject({ side: DoubleSide })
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
