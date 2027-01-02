import * as THREE from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { breaths } from '../../src/body/breath.ts'
import { forward } from '../../src/body/pose.ts'
import { grounded, POSES } from '../../src/body/poses.ts'
import { BONES } from '../../src/body/skeleton.ts'
import { clothesOf, personOf, readCharacter } from '../../src/character/character.ts'
import { loadClothLevels } from '../../src/clothes/levels.ts'
import { styleOf } from '../../src/clothes/style.ts'
import { lying } from '../../src/clothes/moves.ts'
import { outfit } from '../../src/clothes/outfit.ts'
import { allowed, assets, curve } from '../../src/export/data.ts'
import { exportJoints } from '../../src/export/glb.ts'
import { requested } from '../../src/export/licences.ts'
import { motions, RATE } from '../../src/export/motion.ts'
import { lockAtlas } from '../../src/hair/atlas.ts'
import { buildHair } from '../../src/hair/build.ts'
import { muscles } from '../../src/head/base/muscles.ts'
import { MOODS, expressionOf, type Mood } from '../../src/head/moods.ts'
import { LAID, lidMoves, mouthOf, painted, rootOn, shapeWhole, underHair } from '../../src/person/whole.ts'
import { dye } from '../../src/render/dye.ts'
import { KEY, RIM, towards } from '../../src/render/light.ts'
import { createStage } from '../../src/render/stage.ts'
import { figure } from '../../src/viewer/person/figure.ts'

const query = new URLSearchParams(location.search), file = '/out/pr/' + query.get('model')
const sheet = readCharacter(await (await fetch(file + '.character.json')).text())
const person = personOf(sheet), { body, base, plan, folds, design, levels } = await assets()
const shape = shapeWhole(body, base, plan, person), { measures } = shape, rest = exportJoints(shape)
await loadClothLevels()
const worn = outfit(design(styleOf(sheet.clothes)), shape.body, measures), hair = buildHair(person, shape.head, underHair(plan, shape, worn))
const whole = painted(body, plan, person, shape, hair.strands.head)
const roots = {
  beard: rootOn({ ...plan, positions: whole.worn.positions }, hair.parts.beard),
  head: rootOn({ ...worn.shirt, positions: worn.shirt.positions.subarray(0, worn.shirt.outer * 3) }, hair.parts.head, LAID),
}
const original = figure({
  whole, person, plan, folds, roots, hair, levels, outfit: worn, mark: body.worn.mark, atlas: lockAtlas(),
  breaths: breaths(shape.body, rest, person), id: 1, buildMs: 0, hairMs: 0, clothesMs: 0,
})
original.level.fixed = file.includes('/far-') ? 2 : file.includes('/medium-') ? 1 : 0
dye(original.object, person.seed, clothesOf(sheet))
original.learn(lidMoves(base, plan, person, whole))
if (sheet.mood || file.endsWith('-editable')) {
  const mouth = mouthOf(base, plan, person, { origin: whole.head.origin, size: whole.size })
  for (const step of original.feeling({ mouth, muscles: muscles(base, plan) })) await step
}
if (sheet.mood) {
  const { name, strength } = sheet.mood, mood: Mood = MOODS[name]
  original.express(expressionOf(name, strength), (mood.lids ?? 0) * strength, { forehead: 0, frown: 0, eyes: 0, cheeks: 0, ...mood.lines })
}

const wardrobe = query.has('wardrobe')
const model = await new GLTFLoader().loadAsync(file + (wardrobe ? '-close-stand.glb' : '.glb'))
const before = query.has('before') ? await new GLTFLoader().loadAsync(file.replace('/pr/', '/before/') + '.glb') : undefined
const stage = await createStage(document.querySelector('canvas')!, { forceWebGL: true, time: 0 })
if (wardrobe) {
  await stage.renderer.setAnimationLoop(null)
  for (const lamp of stage.scene.children) if (lamp instanceof THREE.DirectionalLight && lamp.castShadow) lamp.shadow.mapSize.set(512, 512)
}
stage.scene.add(original.object)
for (const glb of before ? [before, model] : [model]) {
  stage.scene.add(glb.scene)
  glb.scene.traverse(obj => {
    if ((obj as THREE.Mesh).isMesh) obj.castShadow = obj.receiveShadow = true
  })
}
const mixer = new THREE.AnimationMixer(model.scene)
const previous = before && new THREE.AnimationMixer(before.scene)
const lay = lying(worn, shape.body, measures, folds, whole.scale)
const [walk] = await motions(person, measures, requested(await allowed(), sheet.move?.name === 'walk' ? sheet.move : { name: 'walk' }, []).selections, curve)
if (wardrobe) {
  const { views } = await import('./views.ts')
  Object.assign(window, { wardrobe: views(file, stage, original, model, measures, rest, worn, walk, lay) })
}
const pause = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
async function show(picture: string, exported: boolean) {
  const shoulder = picture === 'shoulder' || picture === 'nape'
  const name = shoulder ? 'armsUp' : picture === 'walk' || picture === 'armsUp' ? picture : 'stand'
  const step = name === 'walk' ? Math.round(walk.poses.length / 4) : 0
  const pose = name === 'walk' ? walk.poses[step] : grounded(measures, POSES[name])
  const world = forward(rest, pose)
  original.object.visible = !before && !exported
  if (before) before.scene.visible = !exported
  model.scene.visible = exported
  const active = before && !exported ? before : model
  const player = previous && !exported ? previous : mixer
  const controls: Record<string, number> = picture === 'blink' ? { eyeBlinkLeft: 1, eyeBlinkRight: 1 } : picture === 'jaw' ? { jawOpen: 0.7 } : {}
  if (file.endsWith('-editable') && (picture === 'blink' || picture === 'jaw')) {
    original.express(picture === 'jaw' ? { jaw_drop: 0.7 } : {})
    let hits = 0
    active.scene.traverse(obj => {
      const mesh = obj as THREE.Mesh
      if (!mesh.morphTargetDictionary || !mesh.morphTargetInfluences) return
      mesh.morphTargetInfluences.fill(0)
      for (const [slot, weight] of Object.entries(controls)) {
        const index = mesh.morphTargetDictionary[slot]
        if (index === undefined) throw new Error('Missing ' + slot)
        mesh.morphTargetInfluences[index] = weight
        hits++
      }
    })
    if (Object.keys(controls).length && !hits) throw new Error('No visible face controls.')
  }
  if (!exported && !before) {
    original.hang({ pose, clothes: lay(pose) })
    original.pose(pose)
    original.look({ head: { yaw: 0, pitch: 0, roll: 0 }, eyes: [{ yaw: 0, pitch: 0 }, { yaw: 0, pitch: 0 }], shut: picture === 'blink' ? 1 : 0 })
  }
  player.stopAllAction()
  const clip = active.animations.find(a => a.name === name)!
  player.clipAction(clip).play()
  player.setTime(step / RATE)
  const jawAngle = picture === 'jawBone' ? 0.26 : 0
  if (jawAngle) {
    if (!before) throw new Error('Use --before to compare the jaw bone on two GLBs.')
    active.scene.getObjectByName('jaw')!.rotateX(jawAngle)
  }
  active.scene.updateMatrixWorld(true)
  const delta = BONES.map((joint, i) => active.scene.getObjectByName(joint)!.getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(...world.position[i])) * 1000)
  const high = person.height * (name === 'armsUp' ? 1.28 : 1.04), portrait = ['face', 'laugh', 'blink', 'jaw'].includes(picture)
  stage.reframe()
  const neck = new THREE.Vector3(...world.position[BONES.indexOf('neck_01')])
  if (shoulder) stage.look([0, person.height - 0.215, 0], 0.5, picture === 'nape' ? 154 : 38)
  else if (picture === 'jawBone') stage.look([0, person.height - 0.215, 0.10], 0.27, 54)
  else if (picture === 'neck') stage.look([0, neck.y + 0.052, neck.z + 0.04], 0.19, 8)
  else stage.look(portrait ? [0, person.height - 0.135, 0.055] : [0, high * 0.5, 0], portrait ? 0.41 : high * 1.09, name === 'walk' ? 45 : 12)
  await pause()
  await pause()
  return {
    name, step, controls, jawAngle, maxMM: Math.max(...delta), positions: Object.fromEntries(BONES.map((b, i) => [b, world.position[i]])),
    lights: [KEY, RIM].map(lamp => ({ direction: towards(lamp), color: new THREE.Color(lamp.color).toArray(), power: lamp.intensity })),
    camera: { position: stage.camera.position.toArray(), quaternion: stage.camera.quaternion.toArray(), fov: stage.camera.fov },
  }
}
Object.assign(window, { show })

/** The same body, camera and lights for the page, the reference file and the new file. */
async function comparisons(mode: string) {
  const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js')
  const old = await new GLTFLoader().loadAsync(file.replace('/pr/', '/before/') + '.glb')
  old.scene.traverse(obj => {
    if ((obj as THREE.Mesh).isMesh) obj.castShadow = obj.receiveShadow = true
  })
  const { scene, renderer, camera, controls } = stage
  await renderer.setAnimationLoop(null)
  scene.add(old.scene)
  old.scene.visible = false
  const reference = await show(file.endsWith('/laugh') ? 'laugh' : 'stand', false)
  const { width, height } = renderer.domElement
  const strip = document.createElement('canvas')
  strip.width = 3 * width
  strip.height = height
  const ctx = strip.getContext('2d')!
  const frames: Record<string, string> = {}
  const subjects = [original.object, old.scene, model.scene]
  const lamps = scene.children.filter((o): o is THREE.DirectionalLight => o instanceof THREE.DirectionalLight)
  const eye = new THREE.Vector3()
  for (const b of ['eye_l', 'eye_r']) eye.add(model.scene.getObjectByName(b)!.getWorldPosition(new THREE.Vector3()))
  eye.multiplyScalar(0.5)
  const head = model.scene.getObjectByName('head')!, turn = head.getWorldQuaternion(new THREE.Quaternion())
  if (mode === 'blink') {
    const target = new THREE.Vector3(...whole.head.eyes[0]).sub(new THREE.Vector3(...rest[BONES.indexOf('head')]))
      .add(new THREE.Vector3(0, -0.001, 0.01)).applyQuaternion(turn).add(head.getWorldPosition(new THREE.Vector3()))
    stage.reframe()
    stage.look(target.toArray(), 0.4, 0)
    camera.position.copy(target).add(new THREE.Vector3(0.03, -0.003, 0.12).applyQuaternion(turn))
    camera.lookAt(target)
    camera.fov = 13
    camera.updateProjectionMatrix()
    const header = 46
    strip.height = header + 5 * height
    ctx.fillStyle = '#202123'
    ctx.fillRect(0, 0, strip.width, strip.height)
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 17px sans-serif'
    ctx.textAlign = 'center'
    for (const [i, title] of ['Page', 'Previous GLB', 'Current GLB'].entries()) ctx.fillText(title, (i + 0.5) * width, 29)
    for (const [row, shut] of [0, 0.25, 0.5, 0.75, 1].entries()) {
      const y = header + row * height
      for (const [i, subject] of subjects.entries()) {
        for (const s of subjects) s.visible = s === subject
        if (i === 0) original.look({ head: { yaw: 0, pitch: 0, roll: 0 }, eyes: [{ yaw: 0, pitch: 0 }, { yaw: 0, pitch: 0 }], shut })
        else {
          let changed = 0
          subject.traverse(obj => {
            const m = obj as THREE.Mesh
            if (!m.morphTargetDictionary || !m.morphTargetInfluences) return
            m.morphTargetInfluences.fill(0)
            for (const name of ['eyeBlinkLeft', 'eyeBlinkRight']) {
              const index = m.morphTargetDictionary[name]
              if (index === undefined) throw new Error('Missing ' + name)
              m.morphTargetInfluences[index] = shut
              changed++
            }
          })
          if (!changed) throw new Error('Use two editable GLBs for the blink comparison.')
        }
        renderer.render(scene, camera)
        ctx.drawImage(renderer.domElement, i * width, y)
      }
      ctx.fillStyle = '#202123'
      ctx.fillRect(9, y + 9, 60, 28)
      ctx.fillStyle = '#ffffff'
      ctx.fillText(shut * 100 + '%', 39, y + 29)
    }
    frames.blink = strip.toDataURL('image/png').split(',')[1]
    return { frames, reference, rows: [], poses: {} }
  }
  const mouth = new THREE.Vector3(...whole.head.landmarks.sto).sub(new THREE.Vector3(...rest[BONES.indexOf('head')]))
    .applyQuaternion(turn).add(head.getWorldPosition(new THREE.Vector3()))
  const frame = (view: string) => {
    stage.reframe()
    const detail = view === 'beard', high = person.height * 1.04
    const target = view === 'back' ? eye.clone().add(new THREE.Vector3(0, 0, -0.08).applyQuaternion(turn))
      : view === 'below' ? eye.clone().add(new THREE.Vector3(0.055, -0.065, -0.04).applyQuaternion(turn))
      : detail ? mouth : eye
    stage.look(view === 'full' ? [0, high / 2, 0] : target.toArray(), view === 'full' ? high * 1.09 : 0.4, 12)
    if (view !== 'full') {
      const distance = detail ? 0.19 : view === 'far' ? 1.2 : 0.4
      controls.minDistance = 0.05
      camera.position.sub(controls.target).setLength(distance).add(controls.target)
      camera.fov = detail ? 45 : 51
      camera.updateProjectionMatrix()
      controls.update()
      if (view === 'back' || view === 'below') {
        const offset = view === 'back' ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0.6, -1, 0.8)
        camera.position.copy(offset.applyQuaternion(turn).setLength(distance).add(target))
        camera.lookAt(target)
      }
      if (Math.abs(camera.position.distanceTo(target) - distance) > 0.0001) throw new Error('Wrong camera distance.')
    }
  }
  const portraits = mode === 'hair' || mode === 'sweep' || mode === 'measure'
  const views = mode === 'angles' ? ['back', 'below']
    : mode === 'faces' || (portraits && hair.spec.beard === 'none') ? ['face']
    : portraits ? ['beard', 'face', 'far'] : ['full', 'face']
  const poses: Record<string, typeof reference> = {}
  for (const light of mode === 'measure' || mode === 'sweep' ? [] : ['studio', 'neutral']) {
    if (light === 'neutral') {
      const room = new RoomEnvironment()
      const probe = new THREE.PMREMGenerator(renderer)
      scene.environment = probe.fromScene(room).texture
      scene.environmentIntensity = 0.35
      room.dispose()
      probe.dispose()
      // Keep one white source with a shadow map. No light shines through the back of the head.
      for (const lamp of lamps) {
        if (!lamp.castShadow) scene.remove(lamp)
        else lamp.color.set(0xffffff)
      }
      if (!lamps.some(l => l.castShadow && l.parent)) throw new Error('No shadowed key light.')
    }
    for (const view of views) {
      frame(view)
      if (light === 'studio' && (portraits || mode === 'faces' || mode === 'angles')) poses[view] = { ...reference, camera: {
        position: camera.position.toArray(), quaternion: camera.quaternion.toArray(), fov: camera.fov,
      } }
      for (const [index, subject] of subjects.entries()) {
        for (const s of subjects) s.visible = s === subject
        renderer.render(scene, camera)
        ctx.drawImage(renderer.domElement, index * width, 0)
      }
      frames[light + '-' + view] = strip.toDataURL('image/png').split(',')[1]
    }
  }
  const rows = portraits && (hair.spec.beard !== 'none' || mode === 'sweep')
    ? await (await import('./coverage.ts')).visibleSkin(renderer, scene, camera, subjects, mouth, turn, frame, mode === 'sweep')
    : []
  return { frames, reference, rows, poses }
}
Object.assign(window, { comparisons })
