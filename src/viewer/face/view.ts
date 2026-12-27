// The face tab: one head, turned by the finger, with a few controls.
import * as THREE from 'three/webgpu'
import { poser, prepareBase, type Base } from '../../head/base/face.ts'
import { unpack } from '../../head/base/file.ts'
import type { Person } from '../../person/person.ts'
import { paintSkin, skinAttributes } from '../../skin/paint.ts'
import { bytes } from '../body/bytes.ts'
import { bounceLight } from '../../render/skin.ts'
import type { View } from '../shell/view.ts'
import { faceControls } from './controls.ts'
import { createLife } from './life.ts'
import { createLook, geometry } from './look.ts'

// Studio set-ups for checking skin under different light: ?light=warm|cold|hard
const lights = {
  warm: { key: 0xffc58f, intensity: 2.6, environment: 0.55, exposure: 1.1, position: [-1.6, 1.0, 1.6] },
  cold: { key: 0xc4d8ff, intensity: 2.3, environment: 0.75, exposure: 1.05, position: [1.8, 0.9, 1.4] },
  hard: { key: 0xffffff, intensity: 4.2, environment: 0.18, exposure: 1.0, position: [-2.4, 1.4, 0.5] },
}

// For pictures: ?smile= and ?blink= from 0 to 1.
const proof = new URLSearchParams(location.search)
let opened: Promise<Base> | undefined
const smile = Number(proof.get('smile') ?? 0), blink = Number(proof.get('blink') ?? 0)
const expression = Object.fromEntries(['l', 'r'].flatMap((side) => [
  [`lip_corner_puller_${side}`, 0.55 * smile], [`cheek_raiser_${side}`, 0.5 * smile], [`upper_lip_raiser_${side}`, 0.2 * smile],
  [`lower_lip_depressor_${side}`, 0.3 * smile], [`eyes_closed_${side}`, blink],
]))

export const view: View = {
  id: 'face',
  label: 'Rosto',
  order: 2,
  mount({ stage, store, panel }) {
    const group = new THREE.Group()
    const bounce = bounceLight()
    stage.scene.add(group, bounce)
    const look = createLook()
    const { skin, eyes, browMaterial, lashMaterial } = look
    const life = createLife(stage, look), skull = life.skull
    group.add(life.neck)
    const meshes = () => [...skull.children, ...group.children].filter((o): o is THREE.Mesh => o instanceof THREE.Mesh)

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
    // A portrait lens: from a metre and a half or more, so nothing behind the nose shrinks.
    const fov = stage.camera.fov
    stage.camera.fov = 11
    stage.camera.updateProjectionMatrix()
    // For pictures: ?az=degrees, ?focus=eye|nose|mouth|ear, ?ui=0 hides the controls.
    const query = new URLSearchParams(location.search)
    const light = lights[query.get('light') as keyof typeof lights]
    const sheet = document.querySelector<HTMLElement>('#sheet')!
    if (query.get('ui') === '0') sheet.hidden = true

    // ?clay=1 shows the bare form, to judge it under the same lights as the skin.
    const clay = query.get('clay') === '1' ? new THREE.MeshStandardNodeMaterial({ color: 0xb8b0a8, roughness: 0.75 }) : undefined
    let framed = 0
    // Read by src/viewer/face/shots.ts to report times and sizes.
    const report = { stage, look, life, store, stats: stage.stats, buildMs: 0, lidsMs: 0 }
    Object.assign(window, { FACE: report })
    const clear = () => {
      for (const mesh of meshes()) mesh.geometry.dispose()
      group.clear()
      skull.clear()
      group.add(life.neck)
    }
    let resting = 0
    let base: Base | undefined
    const build = (person: Person) => {
      if (!base) return
      const start = performance.now()
      clear()
      const make = poser(base, person)
      const { head, parts, irisPlane } = make(expression)
      const paint = paintSkin(head, person)
      const surface = new THREE.Mesh(
        geometry(head, skinAttributes(paint)),
        skin.material,
      )
      surface.castShadow = surface.receiveShadow = true
      group.add(surface)
      look.dress(skull, head, parts, person, irisPlane)
      life.meet(person, head)
      for (const mesh of meshes()) {
        if (clay && ![eyes.cornea, eyes.sclera, browMaterial, lashMaterial].includes(mesh.material as never)) mesh.material = clay
      }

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
      // The lids learn to move once the sliders rest.
      clearTimeout(resting)
      resting = window.setTimeout(() => {
        const from = performance.now()
        life.animate(surface, make, expression)
        report.lidsMs = performance.now() - from
      }, framed ? 180 : 0)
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
    let gone = false
    opened ??= bytes(new URL('../../head/data/head-1.bin', import.meta.url)).then(unpack).then(prepareBase)
    opened.then((ready) => {
      base = ready
      if (!gone) build(store.get())
    }, (why) => {
      opened = undefined
      panel.replaceChildren(`O rosto não carregou (${why}).`)
    })

    let waiting = 0
    const unsubscribe = store.subscribe((person) => {
      cancelAnimationFrame(waiting)
      waiting = requestAnimationFrame(() => build(person))
      sync(person)
    })

    const sync = faceControls({ store, panel })

    return () => {
      gone = true
      unsubscribe()
      cancelAnimationFrame(waiting)
      clearTimeout(resting)
      life.dispose()
      stage.scene.remove(group, bounce)
      sheet.hidden = false
      clear()
      key.position.copy(before.position)
      key.target.position.copy(before.target)
      key.color.copy(before.color)
      key.intensity = before.intensity
      frustum(before.half)
      Object.assign(key.shadow, { normalBias: before.normalBias, bias: before.bias, radius: before.radius })
      stage.scene.environmentIntensity = before.environment
      stage.renderer.toneMappingExposure = before.exposure
      stage.controls.minDistance = before.near
      stage.camera.fov = fov
      stage.camera.updateProjectionMatrix()
    }
  },
}
