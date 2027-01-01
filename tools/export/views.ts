import * as THREE from 'three/webgpu'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { forward, type Pose } from '../../src/body/pose.ts'
import { grounded, POSES } from '../../src/body/poses.ts'
import { mul, rx, ry } from '../../src/body/quat.ts'
import { bone, BONES } from '../../src/body/skeleton.ts'
import type { Outfit } from '../../src/clothes/outfit.ts'
import { RATE, type Clip } from '../../src/export/motion.ts'
import type { Measures } from '../../src/person/targets.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { KEY, RIM, towards } from '../../src/render/light.ts'
import type { Stage } from '../../src/render/stage.ts'
import type { Figure } from '../../src/viewer/person/figure.ts'

export function views(file: string, stage: Stage, page: Figure, first: GLTF, measures: Measures, rest: Vec3[], worn: Outfit, walk: Clip, lay: (pose: Pose) => Float32Array) {
  const { renderer, scene, camera } = stage
  const loader = new GLTFLoader()
  const stand = grounded(measures, POSES.stand), up = grounded(measures, POSES.armsUp)
  const middle = Math.round(walk.poses.length / 4), height = measures.stature
  const point = new THREE.Vector3()
  const targets = new Map<string, GLTF>([['close-stand', first]])
  let maxMM = 0
  async function place(size: 'close' | 'medium' | 'far', pose: Pose, step = 0, aim?: [number, number]) {
    const name = pose === up ? 'armsUp' : pose === stand ? 'stand' : 'walk'
    const key = size + (name === 'armsUp' ? '-armsUp' : '-stand')
    if (!targets.has(key)) {
      const next = await loader.loadAsync(file + '-' + key + '.glb')
      next.scene.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true })
      scene.add(next.scene)
      targets.set(key, next)
    }
    const glb = targets.get(key)!
    for (const target of targets.values()) target.scene.visible = false
    page.object.visible = true
    page.level.fixed = size === 'close' ? 0 : size === 'medium' ? 1 : 2
    const mixer = new THREE.AnimationMixer(glb.scene)
    mixer.clipAction(glb.animations.find(a => a.name === name)!).play()
    mixer.setTime(step / RATE)
    if (aim) {
      pose = { ...pose, rotations: pose.rotations.slice() }
      for (const joint of ['neck_01', 'neck_02', 'head']) {
        const i = bone(joint)
        pose.rotations[i] = mul(ry(aim[1] * Math.PI / 540), rx(aim[0] * Math.PI / 540), pose.rotations[i])
        glb.scene.getObjectByName(joint)!.quaternion.fromArray(pose.rotations[i])
      }
    }
    page.hang({ pose, clothes: lay(pose) })
    page.pose(pose)
    glb.scene.updateMatrixWorld(true)
    const { position } = forward(rest, pose)
    BONES.forEach((b, i) => {
      glb.scene.getObjectByName(b)!.getWorldPosition(point)
      maxMM = Math.max(maxMM, 1000 * point.distanceTo(new THREE.Vector3(...position[i])))
    })
    return { glb, position, name, step }
  }
  return async (mode: string) => {
    const movie = mode === 'movie', sheet = mode === 'sheet' || mode === 'far'
    const width = sheet ? 94 : movie ? 288 : 420, high = sheet ? 172 : movie ? 448 : 396
    renderer.setDrawingBufferSize(width, high, 1)
    camera.aspect = width / high
    camera.clearViewOffset()
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!
    canvas.width = width * (sheet ? 6 : 2)
    canvas.height = high * (sheet ? 3 : 1)
    const pictures: Record<string, string> = {}, references: Record<string, unknown> = {}
    const save = (key: string) => { pictures[key] = canvas.toDataURL().split(',')[1] }
    function pair(target: Awaited<ReturnType<typeof place>>, center: Vec3, span: number, angle: number, column = 0, row = 0, elevation = 0) {
      stage.reframe()
      stage.look(center, span, angle)
      if (elevation) {
        camera.position.y += elevation
        camera.lookAt(...center)
      }
      for (const i of [0, 1]) {
        page.object.visible = i === 0
        target.glb.scene.visible = i === 1
        // Several poses can be drawn within one browser frame. Advance the
        // skinning cache even when there has been no requestAnimationFrame.
        renderer.updateFrame(1 / 30)
        renderer.render(scene, camera)
        ctx.drawImage(renderer.domElement, (2 * column + i) * width, row * high)
      }
    }
    const full = (arms: boolean): Vec3 => [0, height * (arms ? 0.62 : 0.5), 0]
    if (movie) {
      for (let t = 0; t < walk.poses.length - 1; t += 2) {
        const frame = await place('close', walk.poses[t], t)
        pair(frame, full(false), height * 1.09, 53)
        save(String(t / 2).padStart(3, '0'))
      }
    } else if (sheet) {
      for (const size of ['close', 'medium', 'far'] as const) {
        if (mode === 'far' && size !== 'far') continue
        for (const [row, pose] of [stand, up, walk.poses[middle]].entries()) {
          const frame = await place(size, pose, row === 2 ? middle : 0)
          for (const [column, angle] of [0, 90, 180].entries()) {
            pair(frame, full(pose === up), height * (pose === up ? 1.39 : 1.09), angle, column, row)
            if (size === 'close' && !column && pose !== up) references['close-stand-' + frame.name] = {
              name: frame.name, step: frame.step, maxMM, positions: Object.fromEntries(BONES.map((b, i) => [b, frame.position[i]])),
              lights: [KEY, RIM].map(lamp => ({ direction: towards(lamp), color: new THREE.Color(lamp.color).toArray(), power: lamp.intensity })),
              camera: { position: camera.position.toArray(), quaternion: camera.quaternion.toArray(), fov: camera.fov },
            }
          }
        }
        save(size)
      }
    } else {
      const front = await place('close', stand)
      const focus = (key: string, at: Vec3, span: number, angle: number, lift = 0) => {
        pair(front, at, span, angle, 0, 0, lift)
        save(key)
      }
      const [x, y, z] = front.position[bone('foot_l')]
      focus('laces', [x, y, z + 0.09], 0.22, 33, 0.17)
      focus('opening', [x, y + 0.06, z], 0.26, 115, 0.12)
      const knee = front.position[bone('calf_l')]
      if (worn.ankle[0] < 0) {
        focus('hem', [knee[0], knee[1] + 0.085, knee[2]], 0.33, 27)
        focus('fork', [0, worn.hips - 0.15, 0], 0.46, 0)
        focus('sock', [knee[0], knee[1] - 0.085, knee[2]], 0.22, 20)
        const t = 12, stride = await place('close', walk.poses[t], t)
        for (const angle of [-90, 180]) {
          pair(stride, stride.position[bone('calf_r')], 0.36, angle)
          save(angle < 0 ? 'knee-side' : 'knee-back')
        }
      } else {
        focus('hem', [x, y + 0.06, z], 0.36, 45)
        const t = 20, step = await place('close', walk.poses[t], t)
        pair(step, step.position[bone('foot_l')], 0.35, 0)
        save('boot-step')
      }
      if (worn.long) {
        const on = await place('close', stand)
        pair(on, on.position[bone('hand_l')], 0.25, 62)
        save('cuff')
        for (const [key, pitch, yaw] of [['collar', 0, 0], ['bow', 20, 0], ['turn', 0, 50], ['both', 25, 40]] as const) {
          const bent = await place('close', stand, 0, [pitch, yaw])
          pair(bent, bent.position[bone('neck_01')], 0.34, 35)
          save(key)
        }
      }
    }
    return { pictures, references, maxMM }
  }
}
