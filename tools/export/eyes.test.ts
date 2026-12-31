import { Box3, SkinnedMesh, Texture, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { expect, test } from 'vitest'
import { cast } from '../../src/character/cast/index.ts'
import { createCharacter } from '../../src/character/character.ts'
import { exportGLB } from '../../src/export/index.ts'

const people = [
  ...cast,
  { id: '1.40 m', character: createCharacter({ person: { seed: 7401, height: 1.4, sex: 'female' } }) },
  { id: '2.08 m', character: createCharacter({ person: { seed: 7401, height: 2.08, sex: 'male' } }) },
]

test.each(people)('the eye bones turn the globes in place on $id', async ({ character }) => {
  const { glb } = await exportGLB(character, { size: 'far', moves: [] })
  const loader = new GLTFLoader()
  loader.register(() => ({ name: 'geometryOnly', loadTexture: async () => new Texture() }))
  const { scene } = await loader.parseAsync(glb.buffer, '')
  const eyes = scene.getObjectsByProperty('isSkinnedMesh', true).find(
    m => m instanceof SkinnedMesh && !Array.isArray(m.material) && m.material.name === 'Eyes',
  ) as SkinnedMesh
  const position = eyes.geometry.attributes.position
  for (const side of ['eye_l', 'eye_r']) {
    const joint = scene.getObjectByName(side)!, start = joint.quaternion.clone()
    // Pick the globe by its rest coordinates, independently of the exported bone weights.
    const vertices = Array.from({ length: position.count }, (_, i) => i).filter(i => (position.getX(i) > 0) === (side === 'eye_l'))
    const points = () => {
      scene.updateMatrixWorld(true)
      return vertices.map(i => eyes.getVertexPosition(i, new Vector3()))
    }
    const rest = points(), centre = new Box3().setFromPoints(rest).getCenter(new Vector3())
    for (const [x, y] of [[-1, 0], [1, 0], [0, 1], [0, -1]]) {
      joint.quaternion.copy(start)
      joint.rotateX(x * Math.PI / 9).rotateY(y * Math.PI / 9)
      const moved = points(), now = new Box3().setFromPoints(moved).getCenter(new Vector3())
      expect(Math.max(...moved.map((p, i) => p.distanceTo(rest[i]))), side + ' has to turn').toBeGreaterThan(0.003)
      expect(1000 * now.distanceTo(centre), side + ' center drift in mm').toBeLessThan(0.5)
    }
    joint.quaternion.copy(start)
  }
}, 60_000)
