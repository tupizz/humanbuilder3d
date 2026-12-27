// What a head is dressed in: the materials of its parts, and the values that change with the person.
import * as THREE from 'three/webgpu'
import type { Head } from '../../head/head.ts'
import type { Part } from '../../head/parts.ts'
import type { Person } from '../../person/person.ts'
import { createRng } from '../../person/rng.ts'
import { hairColor, moles } from '../../skin/paint.ts'
import { eyeMaterials } from '../../render/eye.ts'
import { skinMaterial } from '../../render/skin.ts'

const irisColors = [0x321b0f, 0x412617, 0x5b3c22, 0x675631, 0x596243, 0x526776]

function irisColor(person: Person) {
  const draw = createRng(person.seed, 'face.iris').next() * (1 - 0.7 * person.skin.melanin)
  const at = [0.45, 0.68, 0.79, 0.86, 0.92].findIndex((limit) => draw < limit)
  return irisColors[at < 0 ? irisColors.length - 1 : at]
}

export function geometry(part: Part, attributes: Record<string, [Float32Array, number]> = {}) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(part.positions, 3))
  for (const [name, [data, size]] of Object.entries(attributes)) g.setAttribute(name, new THREE.BufferAttribute(data, size))
  g.setIndex(new THREE.BufferAttribute(part.indices, 1))
  g.computeVertexNormals()
  return g
}

/** The two eyeballs of one part, each around its own centre. */
function eyeballs({ positions, indices }: Part, eyes: Head['eyes']): Part[] {
  return eyes.map((eye) => {
    const side = Math.sign(eye[0])
    return { positions: positions.map((v, i) => v - eye[i % 3]), indices: indices.filter((_, i) => positions[indices[i - (i % 3)] * 3] * side > 0) }
  })
}

/** Where the neck stands below the jaw: how far forward its axis is, its radius, the height it reaches. */
function neckOf({ positions, landmarks }: Head): [number, number, number] {
  const top = landmarks.go[1]
  let radius = 0, forward = 0
  for (let i = 0; i < positions.length; i += 3) {
    if (Math.abs(positions[i + 1] - top + 0.045) < 0.006 && positions[i] > radius) [radius, forward] = [positions[i], positions[i + 2]]
  }
  return [forward, radius, top]
}

export function createLook() {
  const skin = skinMaterial()
  const eyes = eyeMaterials()
  const hairMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 0.55, side: THREE.DoubleSide })
  const browMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, side: THREE.DoubleSide })
  const lashMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, side: THREE.DoubleSide })
  const tooth = new THREE.MeshPhysicalNodeMaterial({ color: 0xb3a68a, roughness: 0.24 })
  const gum = new THREE.MeshPhysicalNodeMaterial({ color: 0x8a3b3b, roughness: 0.3 })
  const caruncle = new THREE.MeshPhysicalNodeMaterial({ color: 0x8a4a42, roughness: 0.35 })
  const tear = new THREE.MeshPhysicalNodeMaterial({ color: 0x9a8880, roughness: 0.08, transparent: true, opacity: 0.12 })
  const materials: Record<string, THREE.Material> = {
    caruncle, tear,
    sclera: eyes.sclera, cornea: eyes.cornea, brows: browMaterial, lashes: lashMaterial,
    upper: tooth, lower: tooth, gums: gum, tongue: gum,
  }

  return {
    skin, eyes, materials, browMaterial, lashMaterial,
    /** The parts of the head as meshes, and every uniform that is this person's own. */
    dress(group: THREE.Object3D, head: Head, parts: Record<string, Part>, person: Person, irisPlane = 10.2, size = 1) {
      eyes.plane.value = irisPlane
      for (const [name, part] of Object.entries(parts)) {
        // The cornea dome draws the iris itself.
        if (!materials[name]) continue
        const eyeball = name === 'cornea' || name === 'sclera'
        for (const [i, one] of (eyeball ? eyeballs(part, head.eyes) : [part]).entries()) {
          const mesh = new THREE.Mesh(geometry(one), materials[name])
          mesh.name = eyeball ? `eye${i}` : name
          // The eye is drawn in the millimetres of the model, so a larger head carries a larger mesh of the same eye.
          if (eyeball) {
            mesh.position.set(...head.eyes[i])
            mesh.geometry.scale(1 / size, 1 / size, 1 / size)
            mesh.scale.setScalar(size)
          }
          mesh.receiveShadow = true
          mesh.castShadow = name !== 'cornea'
          group.add(mesh)
        }
      }
      eyes.iris.value.set(irisColor(person))
      eyes.lid.value = (Math.max(...head.lashes[0].map((p) => p[1])) - head.eyes[0][1]) * 1000 / size
      const [ox, oy, oz] = head.origin
      skin.frame.value.set(ox, oy, oz, head.shape.ageing)
      // Where the lines of the face start, how far apart they lie, how deep they run on the forehead and beside the eyes.
      const random = createRng(person.seed, 'face.lines')
      skin.own.value.set(random.next() * 20, 640 + 260 * random.next(), 0.5 + 0.9 * random.next(), 0.5 + 0.8 * random.next())
      skin.mouth.value.set(...head.landmarks.sto).sub(new THREE.Vector3(ox, oy, oz))
      skin.neck.value.set(...neckOf(head))
      const outer = head.lashes[0][head.lashes[0].length - 1]
      skin.corner.value.set(Math.abs(outer[0]), outer[1] - oy, outer[2])
      const marks = moles(head, person)
      skin.moles.forEach((m, i) => {
        const mark = marks[i]
        m.place.value.set(...(mark?.place ?? ([0, 0, 0] as const)), mark?.radius ?? 0)
        m.tone.value = mark?.tone ?? 0
      })
      const [r, g, b] = hairColor(person)
      skin.hair.value.setRGB(r, g, b)
      hairMaterial.color.setRGB(r, g, b)
      browMaterial.color.setRGB(r * 0.9, g * 0.9, b * 0.9)
      lashMaterial.color.setRGB(r * 0.45, g * 0.45, b * 0.45)
    },
    dispose() {
      for (const material of new Set([skin.material, hairMaterial, ...Object.values(materials)])) material.dispose()
    },
  }
}
