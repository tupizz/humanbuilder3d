// What a head is dressed in: the materials of its parts, and the values that change with the person.
import * as THREE from 'three/webgpu'
import type { Head } from '../../head/head.ts'
import type { V3 } from '../../head/math.ts'
import type { Part } from '../../head/parts.ts'
import type { Person } from '../../person/person.ts'
import { createRng } from '../../person/rng.ts'
import { hairColor, type Mole } from '../../skin/paint.ts'
import { eyeMaterials } from '../../render/eye.ts'
import { skullOf } from '../../render/light.ts'
import { lipsOf, mouthMaterial } from '../../render/mouth.ts'
import { skinMaterial } from '../../render/skin.ts'

const irisColors = [0x321b0f, 0x412617, 0x5b3c22, 0x675631, 0x596243, 0x526776]

export function irisColor(person: Person) {
  const draw = createRng(person.seed, 'face.iris').next() * (1 - 0.7 * person.skin.melanin)
  const at = [0.45, 0.68, 0.79, 0.86, 0.92].findIndex((limit) => draw < limit)
  return irisColors[at < 0 ? irisColors.length - 1 : at]
}

/** What computeVertexNormals of three.js gives, number by number, at a fraction of its time. */
export function shade(g: THREE.BufferGeometry): void {
  const at = g.getAttribute('position').array, index = g.getIndex()!.array, count = at.length
  if (!g.hasAttribute('normal')) g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count), 3))
  const normal = g.getAttribute('normal') as THREE.BufferAttribute, out = normal.array
  out.fill(0)
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3, x = at[b], y = at[b + 1], z = at[b + 2]
    const ux = at[c] - x, uy = at[c + 1] - y, uz = at[c + 2] - z, vx = at[a] - x, vy = at[a + 1] - y, vz = at[a + 2] - z
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    for (const o of [a, b, c]) {
      out[o] += nx
      out[o + 1] += ny
      out[o + 2] += nz
    }
  }
  for (let o = 0; o < count; o += 3) {
    const by = 1 / (Math.sqrt(out[o] * out[o] + out[o + 1] * out[o + 1] + out[o + 2] * out[o + 2]) || 1)
    out[o] *= by
    out[o + 1] *= by
    out[o + 2] *= by
  }
  normal.needsUpdate = true
}

export function geometry(part: Part, attributes: Record<string, [Float32Array, number]> = {}) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(part.positions, 3))
  for (const [name, [data, size]] of Object.entries(attributes)) g.setAttribute(name, new THREE.BufferAttribute(data, size))
  g.setIndex(new THREE.BufferAttribute(part.indices, 1))
  shade(g)
  return g
}

/** What each part in the mouth is made of: 0 tooth, 0.5 gum, 1 tongue. */
const FLESH: Record<string, number> = { upper: 0, lower: 0, gums: 0.5, tongue: 1 }
/** What the material of the mouth reads; without `along`, as at rest, a tooth is of one colour. */
export const inMouth = (name: string, { positions, along }: Part & { along?: Float32Array }): Record<string, [Float32Array, number]> => ({ mouth: [Float32Array.from({ length: (positions.length / 3) * 2 }, (_, i) => (i % 2 ? FLESH[name] : (along?.[i / 2] ?? 0.6))), 2] })

/** The two eyeballs of one part, each around its own centre. */
function eyeballs({ positions, indices }: Part, eyes: Head['eyes']): Part[] {
  return eyes.map((eye) => {
    const side = Math.sign(eye[0])
    return { positions: positions.map((v, i) => v - eye[i % 3]), indices: indices.filter((_, i) => positions[indices[i - (i % 3)] * 3] * side > 0) }
  })
}

export function createLook() {
  const skin = skinMaterial()
  const eyes = eyeMaterials()
  const hairMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 0.55, side: THREE.DoubleSide })
  const browMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, side: THREE.DoubleSide })
  const lashMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, side: THREE.DoubleSide })
  const lips = lipsOf(), mouth = mouthMaterial()
  const caruncle = new THREE.MeshPhysicalNodeMaterial({ color: 0x6b362f, roughness: 0.35 })
  const tear = new THREE.MeshPhysicalNodeMaterial({ color: 0x9a8880, roughness: 0.08, transparent: true, opacity: 0.12 })
  const materials: Record<string, THREE.Material> = {
    caruncle, tear,
    sclera: eyes.sclera, cornea: eyes.cornea, brows: browMaterial, lashes: lashMaterial,
    upper: mouth, lower: mouth, gums: mouth, tongue: mouth,
  }

  // each stays on its own point of the skin while the face changes
  let moled: Mole[] = []

  /** Everything the skin and the eyes are told about where this face lies. */
  function place(head: Head, size: number) {
    eyes.lid.value = (Math.max(...head.lashes[0].map((p) => p[1])) - head.eyes[0][1]) * 1000 / size
    const [ox, oy, oz] = head.origin
    skin.frame.value.set(ox, oy, oz, head.shape.ageing)
    skin.mouth.value.set(...head.landmarks.sto).sub(new THREE.Vector3(ox, oy, oz))
    for (const [on, at] of [[skin.wing, head.landmarks.al], [skin.lipEnd, head.landmarks.ch]] as const) on.value.set(Math.abs(at[0]), at[1] - oy, at[2] - oz)
    skin.material.skull.wear(skullOf(head))
    const outer = head.lashes[0][head.lashes[0].length - 1]
    skin.corner.value.set(Math.abs(outer[0]), outer[1] - oy, outer[2])
    moled.forEach(({ on, by }, i) => {
      const at = skin.moles[i].place.value
      at.set(head.positions[on * 3] + by[0], head.positions[on * 3 + 1] + by[1], head.positions[on * 3 + 2] + by[2], at.w)
    })
  }
  const eyeOf = (positions: Float32Array, eye: V3, size: number) => positions.map((v, i) => (v - eye[i % 3]) / size)

  return {
    skin, eyes, materials, browMaterial, lashMaterial, lips,
    /** Moves the parts and all that hangs on them to another shape of the same face. */
    reshape(group: THREE.Object3D, head: Head, parts: Record<string, Part>, size: number) {
      place(head, size)
      for (const mesh of group.children as THREE.Mesh[]) {
        // what was fitted for a face that moves is put in its place by whoever fitted it
        if (mesh.userData.fitted) continue
        const part = parts[mesh.userData.part as string], eye = mesh.userData.eye as number | undefined, position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute
        if (eye !== undefined) {
          mesh.position.set(...head.eyes[eye])
          mesh.scale.setScalar(size)
        }
        position.array.set(eye === undefined ? part.positions : eyeOf(part.positions, head.eyes[eye], size))
        position.needsUpdate = true
        shade(mesh.geometry)
      }
    },
    /** The parts of the head as meshes, and every uniform that is this person's own. */
    dress(group: THREE.Object3D, head: Head, parts: Record<string, Part>, person: Person, moles: Mole[], irisPlane = 10.2, size = 1) {
      eyes.plane.value = irisPlane
      for (const [name, part] of Object.entries(parts)) {
        // The cornea dome draws the iris itself.
        if (!materials[name]) continue
        const eyeball = name === 'cornea' || name === 'sclera'
        for (const [i, one] of (eyeball ? eyeballs(part, head.eyes) : [part]).entries()) {
          const mesh = new THREE.Mesh(geometry(one, name in FLESH ? inMouth(name, one) : {}), materials[name])
          mesh.name = eyeball ? `eye${i}` : name
          mesh.userData = eyeball ? { part: name, eye: i } : { part: name, ...(name in FLESH && { lips }) }
          // The eye is drawn in the millimetres of the model, so a larger head carries a larger mesh of the same eye.
          if (eyeball) {
            mesh.position.set(...head.eyes[i])
            mesh.geometry.scale(1 / size, 1 / size, 1 / size)
            mesh.scale.setScalar(size)
          }
          mesh.receiveShadow = true
          // the map of shadows is too coarse for what lies behind the lips
          mesh.castShadow = name !== 'cornea' && !(name in FLESH)
          group.add(mesh)
        }
      }
      eyes.iris.value.set(irisColor(person))
      moled = moles
      moled.forEach(({ radius, tone }, i) => {
        skin.moles[i].tone.value = tone
        skin.moles[i].place.value.w = radius
      })
      place(head, size)
      // Where the lines of the face start, how far apart they lie, how deep they run on the forehead and beside the eyes.
      const random = createRng(person.seed, 'face.lines')
      skin.own.value.set(random.next() * 20, 640 + 260 * random.next(), 0.5 + 0.9 * random.next(), 0.5 + 0.8 * random.next())
      const [r, g, b] = hairColor(person)
      skin.hair.value.setRGB(r, g, b)
      hairMaterial.color.setRGB(r, g, b)
      browMaterial.color.setRGB(r * 0.9, g * 0.9, b * 0.9)
      lashMaterial.color.setRGB(r * 0.45, g * 0.45, b * 0.45)
    },
    dispose() {
      for (const material of new Set([skin.material, hairMaterial, ...Object.values(materials)])) if (material !== mouth) material.dispose()
    },
  }
}
