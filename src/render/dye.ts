/** Garment colors and patterns are uniforms. The legacy color names override the matching swatches in a complete outfit. */
import * as THREE from 'three/webgpu'
import type { CharacterClothes } from '../character/character.ts'
import { coloursOf, SHOES } from '../clothes/colors.ts'
import { SHOE } from './bodyMesh.ts'
import { printCloth, printShoe } from './cloth.ts'

export interface Colors { pieces?: CharacterClothes; shirt?: THREE.ColorRepresentation; trousers?: THREE.ColorRepresentation; shoes?: THREE.ColorRepresentation }

export function dye(object: THREE.Object3D, seed: number, colors: Colors = {}): void {
  const skinned = object.children.filter((o): o is THREE.SkinnedMesh => o instanceof THREE.SkinnedMesh), drawn = coloursOf(seed)
  const cloth = skinned.filter(({ geometry }) => geometry.hasAttribute('rest') && geometry.hasAttribute('cut'))
  const { pieces } = colors, shoe = colors.shoes ?? pieces?.shoes.color ?? SHOES
  for (const [i, part] of (['shirt', 'trousers'] as const).entries()) {
    const garment = i ? pieces?.bottom : pieces?.top
    if (cloth[i]) printCloth(cloth[i].material as THREE.MeshPhysicalNodeMaterial, colors[part] ?? garment?.color ?? drawn[part], garment?.pattern)
  }
  for (const { material, name, geometry } of skinned) {
    if (Array.isArray(material)) printShoe(material[SHOE] as THREE.MeshStandardNodeMaterial, geometry, shoe, pieces?.shoes.pattern)
    if (!geometry.hasAttribute('trim')) continue
    const garment = pieces?.[name as keyof CharacterClothes]
    printCloth(material as THREE.MeshPhysicalNodeMaterial, name === 'shoes' ? shoe : garment?.color ?? 0xffffff, garment?.pattern)
  }
}
