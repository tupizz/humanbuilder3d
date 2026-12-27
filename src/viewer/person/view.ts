/** The person tab: the walking body wearing its own head and skin. */
import * as THREE from 'three/webgpu'
import { axisAngle, mul } from '../../body/quat.ts'
import { restJoints } from '../../body/rig.ts'
import { BONES } from '../../body/skeleton.ts'
import type { Head } from '../../head/head.ts'
import type { Part } from '../../head/parts.ts'
import { createRig, type Rig } from '../../motion/solver.ts'
import { gait, walk, type Frame } from '../../motion/walk.ts'
import type { JoinedPerson } from '../../person/join.ts'
import { measure } from '../../person/measure.ts'
import type { Person } from '../../person/person.ts'
import { bodyMesh, floorMarks, type BodyMesh } from '../../render/bodyMesh.ts'
import { skullOf, type Skull } from '../../render/light.ts'
import { bounceLight } from '../../render/skin.ts'
import { skinAttributes, type SkinPaint } from '../../skin/paint.ts'
import { faceControls } from '../face/controls.ts'
import type { HairData } from '../../hair/build.ts'
import { hairObject, type HairObject } from '../../render/hair.ts'
import { tintRoots } from '../hair/wear.ts'
import { createLook } from '../face/look.ts'
import type { View } from '../shell/view.ts'

interface Grown { hairFor: Person; hair: HairData; hairMs: number }
interface Built { person: Person; joined: JoinedPerson; cloth: Uint8Array; head: Head; parts: Record<string, Part>; paint: SkinPaint; newBody: boolean; buildMs: number }

export const view: View = {
  id: 'person',
  label: 'Pessoa',
  order: 3,
  mount({ stage, store, panel }) {
    // For pictures: ?turn=degrees of the head, ?focus=neck|head, ?az, ?light=rake, ?t= a still moment, ?v= speed, ?ui=0.
    const query = new URLSearchParams(location.search)
    const speed = Number(query.get('v') ?? 1.2)
    const turn = (Number(query.get('turn') ?? 0) * Math.PI) / 180
    const focus = query.get('focus')
    const sheet = document.querySelector<HTMLElement>('#sheet')!
    if (query.get('ui') === '0') sheet.hidden = true

    const look = createLook()
    const bounce = bounceLight()
    const marks = floorMarks()
    stage.scene.add(bounce, marks.object)
    const key = stage.scene.children.find((c): c is THREE.DirectionalLight => c instanceof THREE.DirectionalLight)!
    const before = { position: key.position.clone(), near: stage.controls.minDistance }
    stage.controls.minDistance = 0.3
    // Close on head or neck, take the portrait lens of the face view.
    const fov = stage.camera.fov
    if (focus) (stage.camera.fov = 11), stage.camera.updateProjectionMatrix()

    const sync = faceControls({ store, panel })

    let shown: { mesh: BodyMesh; rig: Rig; person: Person; face: THREE.Group; surface: THREE.SkinnedMesh; skull: Skull; hair?: HairObject } | undefined
    let framed = 0
    const report = { stats: stage.stats, buildMs: 0, changeMs: 0, newBody: true, hairMs: 0, hairTriangles: 0 }
    Object.assign(window, { PERSONVIEW: report })

    const drop = () => {
      if (!shown) return
      stage.scene.remove(shown.mesh.object)
      for (const mesh of shown.face.children as THREE.Mesh[]) mesh.geometry.dispose()
      shown.hair?.dispose()
      shown.mesh.dispose()
    }

    // one build at a time, and only the newest request after it
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    let busy = false, waiting: Person | undefined, asked = 0
    const ask = (p: Person) => {
      sync(p)
      if (busy) return void (waiting = p)
      busy = true
      asked = performance.now()
      worker.postMessage(p)
    }
    worker.onmessage = ({ data }: MessageEvent<Built | Grown>) => {
      if ('hair' in data) {
        // hair of someone who has already gone is dropped
        if (!shown || JSON.stringify(shown.person) !== JSON.stringify(data.hairFor)) return
        shown.hair = hairObject(data.hair, { skeleton: shown.surface.skeleton, bindMatrix: shown.surface.bindMatrix }, shown.skull)
        shown.mesh.object.add(shown.hair.object)
        tintRoots(look, data.hair)
        report.hairMs = data.hairMs
        report.hairTriangles = shown.hair.triangles
        ;(window as unknown as { HAIR: boolean }).HAIR = true
        return
      }
      busy = false
      const { person, joined, head, parts, paint } = data
      const measures = measure(person)
      const rig = createRig(measures)
      const mesh = bodyMesh(joined, data.cloth, measures)
      // The body hands over flat colours: bare skin takes the material of the face, on the same data.
      const surface = mesh.object.children.find((c): c is THREE.SkinnedMesh => c instanceof THREE.SkinnedMesh)!
      for (const [name, [values, size]] of Object.entries(skinAttributes(paint))) surface.geometry.setAttribute(name, new THREE.BufferAttribute(values, size))
      surface.geometry.deleteAttribute('uv')
      surface.material = [look.skin.material, (surface.material as THREE.Material[])[1]]
      // Eyes, teeth, brows and lashes ride on the head bone, in the coordinates they were made in.
      const face = new THREE.Group()
      face.position.fromArray(restJoints(measures)[BONES.indexOf('head')]).negate()
      look.dress(face, head, parts, person)
      mesh.object.getObjectByName('head')!.add(face)
      drop()
      stage.scene.add(mesh.object)
      shown = { mesh, rig, person, face, surface, skull: skullOf(head) }
      previous = undefined
      report.buildMs = data.buildMs
      report.newBody = data.newBody
      report.changeMs = performance.now() - asked

      if (framed !== person.height) {
        framed = person.height
        const top = head.origin[1]
        // heights are in metres of the view; a phone held upright is less than half as wide
        const close: Record<string, [number, number]> = { neck: [top - 0.08, 0.66], head: [top - 0.03, 0.62] }
        const [y, height] = close[focus ?? ''] ?? [person.height * 0.54, person.height * 1.3]
        stage.look([0, y, 0], height, Number(query.get('az') ?? (focus ? 90 : 35)))
        if (query.get('light') === 'rake') key.position.set(-2.4, y + 0.9, 0.35), key.target.position.set(0, y, 0)
      }
      ;(window as unknown as { PERSON: boolean }).PERSON = true
      if (waiting) {
        const next = waiting
        waiting = undefined
        ask(next)
      }
    }

    let phase = 0, distance = 0
    let previous: Frame | undefined
    const stop = stage.onFrame((_, delta) => {
      if (!shown) return
      const g = gait(shown.person, shown.rig, speed)
      if (query.has('t')) (phase = Number(query.get('t')) / g.period), (distance = 0)
      else (phase += delta / g.period), (distance += speed * delta)
      previous = walk(shown.rig, shown.person, speed, phase * g.period, previous?.angles)
      const rotations = previous.pose.rotations.slice()
      // a turn of the head is shared by the two neck bones and the head itself
      for (const [bone, share] of [['neck_01', 0.25], ['neck_02', 0.3], ['head', 0.45]] as const) {
        const i = BONES.indexOf(bone)
        if (turn) rotations[i] = mul(axisAngle([0, 1, 0], turn * share), rotations[i])
      }
      shown.mesh.pose({ ...previous.pose, rotations }, previous.travelled, {})
      marks.move(distance)
    })

    const unsubscribe = store.subscribe(ask)
    ask(store.get())

    return () => {
      stop()
      unsubscribe()
      worker.terminate()
      drop()
      stage.scene.remove(bounce, marks.object)
      key.position.copy(before.position)
      stage.controls.minDistance = before.near
      stage.camera.fov = fov
      stage.camera.updateProjectionMatrix()
      sheet.hidden = false
      panel.replaceChildren()
    }
  },
}
