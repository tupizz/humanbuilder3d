/** Colors for the clothes of a figure. They are values that the shaders read, so nothing is made or compiled again. */
import * as THREE from 'three/webgpu'
import { coloursOf, SHOES } from '../clothes/colors.ts'
import { SHOE } from './bodyMesh.ts'
import { colorCloth } from './cloth.ts'

export interface Colors { shirt?: THREE.ColorRepresentation; trousers?: THREE.ColorRepresentation; shoes?: THREE.ColorRepresentation }

/** What nobody named is as the seed drew it. */
export function dye(object: THREE.Object3D, seed: number, colors: Colors = {}): void {
  const skinned = object.children.filter((o): o is THREE.SkinnedMesh => o instanceof THREE.SkinnedMesh), drawn = coloursOf(seed)
  const cloth = skinned.filter(({ geometry }) => geometry.hasAttribute('rest') && geometry.hasAttribute('cut'))
  for (const [i, part] of (['shirt', 'trousers'] as const).entries()) if (cloth[i]) colorCloth(cloth[i].material as THREE.MeshPhysicalNodeMaterial, colors[part] ?? drawn[part])
  for (const { material } of skinned) if (Array.isArray(material)) (material[SHOE] as THREE.MeshStandardNodeMaterial).color.set(colors.shoes ?? SHOES)
}
