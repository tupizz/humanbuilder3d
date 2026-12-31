import * as THREE from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { breaths } from '../../src/body/breath.ts'
import { forward } from '../../src/body/pose.ts'
import { grounded, POSES } from '../../src/body/poses.ts'
import { restJoints } from '../../src/body/rig.ts'
import { BONES } from '../../src/body/skeleton.ts'
import { clothesOf, personOf, readCharacter } from '../../src/character/character.ts'
import { lying } from '../../src/clothes/moves.ts'
import { outfit } from '../../src/clothes/outfit.ts'
import { allowed, assets, curve } from '../../src/export/data.ts'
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
const person = personOf(sheet), { body, base, plan, folds, cut, levels } = await assets()
const shape = shapeWhole(body, base, plan, person), { measures } = shape, rest = restJoints(measures)
const worn = outfit(cut, shape.body, measures), hair = buildHair(person, shape.head, underHair(plan, shape, worn))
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

const model = await new GLTFLoader().loadAsync(file + '.glb')
const stage = await createStage(document.querySelector('canvas')!, { forceWebGL: true, time: 0 })
stage.scene.add(original.object, model.scene)
model.scene.traverse(obj => {
  if ((obj as THREE.Mesh).isMesh) obj.castShadow = obj.receiveShadow = true
})
const mixer = new THREE.AnimationMixer(model.scene)
const lay = lying(worn, shape.body, measures, folds, whole.scale)
const [walk] = await motions(person, measures, requested(await allowed(), sheet.move?.name === 'walk' ? sheet.move : { name: 'walk' }, []).selections, curve)
const pause = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
async function show(picture: string, exported: boolean) {
  const name = picture === 'walk' || picture === 'armsUp' ? picture : 'stand'
  const step = name === 'walk' ? Math.round(walk.poses.length / 4) : 0
  const pose = name === 'walk' ? walk.poses[step] : grounded(measures, POSES[name])
  const world = forward(rest, pose)
  original.object.visible = !exported
  model.scene.visible = exported
  const controls: Record<string, number> = picture === 'blink' ? { eyeBlinkLeft: 1, eyeBlinkRight: 1 } : picture === 'jaw' ? { jawOpen: 0.7 } : {}
  if (file.endsWith('-editable')) {
    original.express(picture === 'jaw' ? { jaw_drop: 0.7 } : {})
    let hits = 0
    model.scene.traverse(obj => {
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
  if (!exported) {
    original.hang({ pose, clothes: lay(pose) })
    original.pose(pose)
    original.look({ head: { yaw: 0, pitch: 0, roll: 0 }, eyes: [{ yaw: 0, pitch: 0 }, { yaw: 0, pitch: 0 }], shut: picture === 'blink' ? 1 : 0 })
  }
  mixer.stopAllAction()
  const clip = model.animations.find(a => a.name === name)!
  mixer.clipAction(clip).play()
  mixer.setTime(step / RATE)
  model.scene.updateMatrixWorld(true)
  const delta = BONES.map((joint, i) => model.scene.getObjectByName(joint)!.getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(...world.position[i])) * 1000)
  const high = person.height * (name === 'armsUp' ? 1.28 : 1.04), portrait = ['face', 'laugh', 'blink', 'jaw'].includes(picture)
  stage.reframe()
  stage.look(portrait ? [0, person.height - 0.135, 0.055] : [0, high * 0.5, 0], portrait ? 0.41 : high * 1.09, name === 'walk' ? 45 : 12)
  await pause()
  await pause()
  return {
    name, step, controls, maxMM: Math.max(...delta), positions: Object.fromEntries(BONES.map((b, i) => [b, world.position[i]])),
    lights: [KEY, RIM].map(lamp => ({ direction: towards(lamp), color: new THREE.Color(lamp.color).toArray(), power: lamp.intensity })),
    camera: { position: stage.camera.position.toArray(), quaternion: stage.camera.quaternion.toArray(), fov: stage.camera.fov },
  }
}
Object.assign(window, { show })
