// The face tab: one head, turned by the finger, with a few controls.
import * as THREE from 'three/webgpu'
import { buildHeadScene } from '../../head/scene.ts'
import type { Person } from '../../person/person.ts'
import { paintSkin, skinMarks } from '../../skin/paint.ts'
import { bounceLight } from '../../render/skin.ts'
import type { View } from '../shell/view.ts'
import { faceControls } from './controls.ts'
import { createLook, geometry } from './look.ts'

// Studio set-ups for checking skin under different light: ?light=warm|cold|hard
const lights = {
  warm: { key: 0xffc58f, intensity: 2.6, environment: 0.55, exposure: 1.1, position: [-1.6, 1.0, 1.6] },
  cold: { key: 0xc4d8ff, intensity: 2.3, environment: 0.75, exposure: 1.05, position: [1.8, 0.9, 1.4] },
  hard: { key: 0xffffff, intensity: 4.2, environment: 0.18, exposure: 1.0, position: [-2.4, 1.4, 0.5] },
}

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
    const report = { stats: stage.stats, buildMs: 0 }
    Object.assign(window, { FACE: report })
    const build = (person: Person) => {
      const start = performance.now()
      for (const mesh of group.children as THREE.Mesh[]) mesh.geometry.dispose()
      group.clear()
      const { head, parts } = buildHeadScene(person)
      const paint = paintSkin(head, person)
      const surface = new THREE.Mesh(
        geometry(head, { color: [paint.color, 3], marks: [skinMarks(paint), 4] }),
        skin.material,
      )
      surface.castShadow = surface.receiveShadow = true
      group.add(surface)
      look.dress(group, head, parts, person)
      for (const mesh of group.children as THREE.Mesh[]) {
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

    const sync = faceControls({ store, panel })

    return () => {
      unsubscribe()
      cancelAnimationFrame(waiting)
      stage.scene.remove(group, bounce)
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
      stage.camera.fov = fov
      stage.camera.updateProjectionMatrix()
    }
  },
}
