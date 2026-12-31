/** Offline, skeleton-only. The sample is a set of angles, never a model or a bone transform. */
import { AnimationMixer, LoopOnce, Matrix4, Quaternion, Vector3, type Object3D } from 'three'
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import { armAngles, chestAxes, unit, wristRise, type Measured } from './arms.ts'

export type Sample = {
  l: Measured; r: Measured
  chest: Quaternion; head: Quaternion
  rise: { l: number; r: number }
  reach: { l: Vector3; r: Vector3 }
}

/** Resolve both the Max Biped and the plain long names. No side is inferred from a track's order. */
export function readArms(buffer: ArrayBuffer, fps = 30): Sample[] {
  if (!(fps > 0 && fps <= 240)) throw new RangeError('Expected 1 to 240 samples per second')
  // Reject even an unbound mesh. No file with textures should reach a loader.
  if (/\b(?:Mesh|Texture|Video)\b/.test(new TextDecoder('latin1').decode(buffer))) throw new Error('Expected a skeleton, found a mesh or texture')
  const root = new FBXLoader().parse(buffer, '')
  const [clip] = root.animations
  if (root.animations.length !== 1 || !clip || !(clip.duration > 0 && clip.duration <= 300)) throw new Error('Expected one animated take of up to five minutes')
  const all = new Map<string, Object3D>()
  root.traverse(o => {
    if (o.type === 'Mesh' || o.type === 'SkinnedMesh') throw new Error('Unexpected mesh')
    all.set(o.name.toLowerCase().replace(/[^a-z0-9]/g, ''), o)
  })
  const find = (suffix: string, required = true) => {
    const match = [...all].filter(([key]) => new RegExp(`(?:${suffix})$`).test(key))
    if (match.length === 1) return match[0][1]
    if (required || match.length > 1) throw new Error(`Expected one ${suffix}, found ${match.length}`)
  }
  const hip = find('pelvis|hips')!, neck = find('neck|neck1')!
  const spine = find('spine', false), chest = find('spine2|chest', false) ?? neck, head = find('head', false) ?? neck
  const pos = (o: Object3D) => new Vector3().setFromMatrixPosition(o.matrixWorld)
  const chain = (sign: number) => {
    const prefix = sign > 0 ? '(?:left|(?:^|[0-9])l)' : '(?:right|(?:^|[0-9])r)'
    return {
      thigh: find(prefix + '(?:thigh|upleg)', false), clavicle: find(prefix + '(?:clavicle|shoulder)', false),
      sign, shoulder: find(prefix + '(?:upperarm|arm)')!, elbow: find(prefix + '(?:forearm|lowerarm)')!, wrist: find(prefix + 'hand')!,
      index: find(prefix + '(?:finger1|handindex1)', false), little: find(prefix + '(?:finger4|handpinky1)', false),
    }
  }
  const l = chain(1), r = chain(-1)
  const mixer = new AnimationMixer(root), action = mixer.clipAction(clip)
  action.clampWhenFinished = true
  action.setLoop(LoopOnce, 1).play()
  const out: Sample[] = []
  const orientation = (o: Object3D) => o.getWorldQuaternion(new Quaternion())
  let axes: Quaternion | undefined
  const last = Math.ceil(clip.duration * fps - 1e-5)
  for (let i = 0; i <= last; i++) {
    mixer.setTime(i === last ? clip.duration : i / fps)
    root.updateMatrixWorld(true)
    const top = pos(neck), base = pos(hip), frame = chestAxes(pos(l.shoulder), pos(r.shoulder), top, base)
    const limb = ({ shoulder, elbow, wrist, index, little }: typeof l) => ({
      shoulder: pos(shoulder), elbow: pos(elbow), wrist: pos(wrist), index: index && pos(index), little: little && pos(little),
    })
    const left = limb(l), right = limb(r)
    // Calibrate once, including files whose pelvis bone has a non-anatomical local basis.
    if (!axes) {
      const across = l.thigh && r.thigh ? unit(pos(l.thigh).sub(pos(r.thigh))) : frame.x
      const front = unit(across.clone().cross(pos(spine ?? neck).sub(pos(hip))))
      const basis = new Matrix4().makeBasis(across, front.clone().cross(across), front)
      axes = orientation(hip).invert().multiply(new Quaternion().setFromRotationMatrix(basis))
    }
    const pelvis = orientation(hip).multiply(axes).invert(), torso = orientation(chest)
    const reach = ({ shoulder, clavicle }: typeof l) => clavicle
      ? unit(pos(shoulder).sub(pos(clavicle))).applyQuaternion(torso.clone().invert()) : new Vector3()
    out.push({
      l: armAngles(1, left, frame, out.at(-1)?.l), r: armAngles(-1, right, frame, out.at(-1)?.r),
      chest: pelvis.clone().multiply(torso), head: pelvis.multiply(orientation(head)),
      rise: { l: wristRise(left, top, base), r: wristRise(right, top, base) }, reach: { l: reach(l), r: reach(r) },
    })
  }
  return out
}
