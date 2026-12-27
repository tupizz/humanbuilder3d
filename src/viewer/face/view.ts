// The face tab: one head, turned by the finger, with a few controls.
import * as THREE from 'three/webgpu'
import { buildHeadScene } from '../../head/scene.ts'
import type { Part } from '../../head/parts.ts'
import { createRng } from '../../person/rng.ts'
import type { Person } from '../../person/person.ts'
import { hairColor, paintSkin } from '../../skin/paint.ts'
import { eyeMaterials } from '../../render/eye.ts'
import { skinMaterial } from '../../render/skin.ts'
import { slider } from '../shell/controls.ts'
import type { View } from '../shell/view.ts'

const irisColors = [0x2b1709, 0x3a2110, 0x4c2e14, 0x5a4320, 0x55603a, 0x4a6275]

function irisColor(person: Person) {
  const draw = createRng(person.seed, 'face.iris').next() * (1 - 0.7 * person.skin.melanin)
  const at = [0.45, 0.68, 0.79, 0.86, 0.92].findIndex((limit) => draw < limit)
  return irisColors[at < 0 ? irisColors.length - 1 : at]
}

function geometry(part: Part, attributes: Record<string, [Float32Array, number]> = {}) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(part.positions, 3))
  for (const [name, [data, size]] of Object.entries(attributes)) g.setAttribute(name, new THREE.BufferAttribute(data, size))
  g.setIndex(new THREE.BufferAttribute(part.indices, 1))
  g.computeVertexNormals()
  return g
}

// Studio set-ups for checking skin under different light: ?light=warm|cold|hard
const lights = {
  warm: { key: 0xffc58f, intensity: 2.6, environment: 0.55, exposure: 1.1, position: [-1.6, 1.0, 1.6] },
  cold: { key: 0xc4d8ff, intensity: 2.3, environment: 0.75, exposure: 1.05, position: [1.8, 0.9, 1.4] },
  hard: { key: 0xffffff, intensity: 4.2, environment: 0.18, exposure: 1.0, position: [-2.4, 1.4, 0.5] },
}

const percent = (v: number) => `${Math.round(v * 100)} %`
const signed = (v: number) => (v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1))

export const view: View = {
  id: 'face',
  label: 'Rosto',
  order: 2,
  mount({ stage, store, panel }) {
    const group = new THREE.Group()
    stage.scene.add(group)
    const skin = skinMaterial()
    const eyes = eyeMaterials()
    const hairMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 0.55, side: THREE.DoubleSide })
    const browMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, side: THREE.DoubleSide })
    const lashMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, side: THREE.DoubleSide })
    const tooth = new THREE.MeshPhysicalNodeMaterial({ color: 0xcfc3a8, roughness: 0.18 })
    const gum = new THREE.MeshPhysicalNodeMaterial({ color: 0x8a3b3b, roughness: 0.3 })
    const caruncle = new THREE.MeshPhysicalNodeMaterial({ color: 0xa4584f, roughness: 0.25 })
    const tear = new THREE.MeshPhysicalNodeMaterial({ color: 0xffffff, roughness: 0.04, transparent: true, opacity: 0.22 })
    const materials: Record<string, THREE.Material> = {
      caruncle, tear,
      sclera: eyes.sclera, cornea: eyes.cornea, brows: browMaterial, lashes: lashMaterial,
      upper: tooth, lower: tooth, gums: gum, tongue: gum,
    }

    // The stage lights a whole body; for a head the shadow map must be far finer.
    const key = stage.scene.children.find((c): c is THREE.DirectionalLight => c instanceof THREE.DirectionalLight)!
    const before = {
      position: key.position.clone(), target: key.target.position.clone(), color: key.color.clone(), intensity: key.intensity,
      half: key.shadow.camera.right, normalBias: key.shadow.normalBias, bias: key.shadow.bias, radius: key.shadow.radius,
      environment: stage.scene.environmentIntensity, exposure: stage.renderer.toneMappingExposure, near: stage.controls.minDistance,
    }
    const frustum = (half: number) => {
      const c = key.shadow.camera
      c.left = c.bottom = -half
      c.right = c.top = half
      c.updateProjectionMatrix()
    }
    frustum(0.22)
    key.shadow.normalBias = 0.0015
    key.shadow.bias = -0.0001
    key.shadow.radius = 6
    stage.controls.minDistance = 0.25
    // For pictures: ?az=degrees, ?focus=eye|nose|mouth|ear, ?ui=0 hides the controls.
    const query = new URLSearchParams(location.search)
    const light = lights[query.get('light') as keyof typeof lights]
    const sheet = document.querySelector<HTMLElement>('#sheet')!
    if (query.get('ui') === '0') sheet.hidden = true

    // ?clay=1 shows the bare form, to judge it under the same lights as the skin.
    const clay = query.get('clay') === '1' ? new THREE.MeshStandardNodeMaterial({ color: 0xb8b0a8, roughness: 0.75 }) : undefined
    let framed = 0
    // Read by src/viewer/face/shots.ts to report times and sizes.
    const report = { stats: stage.stats, buildMs: 0 }
    Object.assign(window, { FACE: report })
    const build = (person: Person) => {
      const start = performance.now()
      for (const mesh of group.children as THREE.Mesh[]) mesh.geometry.dispose()
      group.clear()
      const { head, parts } = buildHeadScene(person)
      const paint = paintSkin(head, person)
      const surface = new THREE.Mesh(
        geometry(head, { color: [paint.color, 3], stubble: [paint.stubble, 1], thin: [paint.thin, 1], cavity: [paint.cavity, 1], lip: [paint.lip, 1] }),
        skin.material,
      )
      group.add(surface)
      for (const [name, part] of Object.entries(parts)) {
        // The cornea dome draws the iris itself.
        if (materials[name]) group.add(new THREE.Mesh(geometry(part), materials[name]))
      }
      for (const mesh of group.children as THREE.Mesh[]) {
        if (clay && ![eyes.cornea, eyes.sclera, browMaterial, lashMaterial].includes(mesh.material as never)) mesh.material = clay
        mesh.receiveShadow = true
        mesh.castShadow = mesh.material !== eyes.cornea
      }
      eyes.left.value.set(...head.eyes[0])
      eyes.right.value.set(...head.eyes[1])
      eyes.iris.value.set(irisColor(person))
      const [r, g, b] = hairColor(person)
      skin.hair.value.setRGB(r, g, b)
      hairMaterial.color.setRGB(r, g, b)
      browMaterial.color.setRGB(r * 0.9, g * 0.9, b * 0.9)
      lashMaterial.color.setRGB(r * 0.45, g * 0.45, b * 0.45)

      const y = head.origin[1] - 0.012
      key.target.position.set(0, y, 0)
      key.position.set(-1.3, y + 1.5, 1.9)
      if (light) {
        key.color.set(light.key)
        key.intensity = light.intensity
        key.position.set(light.position[0], y + light.position[1], light.position[2])
        stage.scene.environmentIntensity = light.environment
        stage.renderer.toneMappingExposure = light.exposure
      }
      report.buildMs = performance.now() - start
      if (framed !== person.height) {
        framed = person.height
        const l = head.landmarks
        const close: Record<string, [[number, number, number], number]> = {
          eye: [[(l.en[0] + l.ex[0]) / 2, l.en[1], l.en[2]], 0.055],
          nose: [[0, l.sn[1] + 0.012, l.sn[2]], 0.09],
          mouth: [l.sto, 0.085],
          ear: [[l.t[0], l.t[1], l.t[2] - 0.012], 0.095],
        }
        const [target, height] = close[query.get('focus') ?? ''] ?? [[0, y, head.origin[2]] as [number, number, number], 0.34]
        stage.look(target, height, Number(query.get('az') ?? 0))
      }
    }
    build(store.get())

    let waiting = 0
    const unsubscribe = store.subscribe((person) => {
      cancelAnimationFrame(waiting)
      waiting = requestAnimationFrame(() => build(person))
      sync(person)
    })

    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = 'Outra pessoa'
    button.addEventListener('click', () => store.shuffle())
    const bar = document.createElement('div')
    bar.className = 'choices'
    bar.append(button)
    panel.append(bar)

    const person = store.get()
    const share = (label: string, value: number, min: number, max: number, input: (v: number) => void, show: (v: number) => string) =>
      slider(panel, { label, min, max, step: 0.01, value, input, show })
    const faceSlider = (label: string, name: string) =>
      slider(panel, {
        label, min: -2.5, max: 2.5, step: 0.1, value: person.face[name] ?? 0, show: signed,
        input: (v) => store.set({ face: { ...store.get().face, [name]: v } }),
      })
    const sliders = {
      melanin: share('Pele', person.skin.melanin, 0, 1, (v) => store.set({ skin: { melanin: v } }), percent),
      sex: share('Sexo', person.sex, 0, 1, (v) => store.set({ sex: v }), (v) => (v < 0.3 ? 'mulher' : v > 0.7 ? 'homem' : 'meio')),
      age: slider(panel, { label: 'Idade', min: 18, max: 90, step: 1, value: person.age, input: (v) => store.set({ age: v }), show: (v) => `${v}` }),
      fat: share('Gordura', person.fat, 0.08, 0.45, (v) => store.set({ fat: v }), percent),
      width: faceSlider('Rosto', 'width'),
      jaw: faceSlider('Mandíbula', 'jaw'),
      noseWidth: faceSlider('Nariz', 'noseWidth'),
      eyes: faceSlider('Olhos', 'eyes'),
      mouth: faceSlider('Boca', 'mouth'),
    }
    function sync(p: Person) {
      sliders.melanin.set(p.skin.melanin)
      sliders.sex.set(p.sex)
      sliders.age.set(p.age)
      sliders.fat.set(p.fat)
      for (const name of ['width', 'jaw', 'noseWidth', 'eyes', 'mouth'] as const) sliders[name].set(p.face[name] ?? 0)
    }

    return () => {
      unsubscribe()
      cancelAnimationFrame(waiting)
      stage.scene.remove(group)
      sheet.hidden = false
      for (const mesh of group.children as THREE.Mesh[]) mesh.geometry.dispose()
      key.position.copy(before.position)
      key.target.position.copy(before.target)
      key.color.copy(before.color)
      key.intensity = before.intensity
      frustum(before.half)
      Object.assign(key.shadow, { normalBias: before.normalBias, bias: before.bias, radius: before.radius })
      stage.scene.environmentIntensity = before.environment
      stage.renderer.toneMappingExposure = before.exposure
      stage.controls.minDistance = before.near
    }
  },
}
