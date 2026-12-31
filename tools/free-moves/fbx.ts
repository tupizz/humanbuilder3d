/** Offline, skeleton-only. The sample is a set of angles, never a model or a bone transform. */
import { AnimationMixer, LoopOnce, Matrix4, Quaternion, Vector3, type Object3D } from 'three'
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import type { Arm } from '../../src/body/joints.ts'
import { clamp } from '../../src/person/person.ts'

type Measured = Required<Pick<Arm, 'flex' | 'abd' | 'rot' | 'elbow'>> & Pick<Arm, 'pronation' | 'wrist' | 'deviation'>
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
  const unit = (v: Vector3) => {
    if (!(v.length() > 1e-7)) throw new Error('Missing or degenerate bone axis')
    return v.normalize()
  }
  const out: Sample[] = []
  const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1)
  const orientation = (o: Object3D) => o.getWorldQuaternion(new Quaternion())
  let axes: Quaternion | undefined
  const last = Math.ceil(clip.duration * fps - 1e-5)
  for (let i = 0; i <= last; i++) {
    mixer.setTime(i === last ? clip.duration : i / fps)
    root.updateMatrixWorld(true)
    const x = unit(pos(l.shoulder).sub(pos(r.shoulder))), z = unit(x.clone().cross(pos(neck).sub(pos(hip)))), y = z.clone().cross(x)
    const inChest = (a: Object3D, b: Object3D) => {
      const v = unit(pos(b).sub(pos(a)))
      return new Vector3(v.dot(x), v.dot(y), v.dot(z))
    }
    const arm = ({ sign, shoulder, elbow: joint, wrist, index, little }: typeof l, prev?: Measured): Measured => {
      const up = inChest(shoulder, joint), lower = inChest(joint, wrist)
      const flex = Math.atan2(up.z, -up.y), abd = Math.asin(clamp(up.x * sign, -1, 1))
      const inUpper = (v: Vector3) => v.applyAxisAngle(X, flex).applyAxisAngle(Z, -sign * abd)
      const fore = inUpper(lower), elbow = Math.acos(clamp(-fore.y, -1, 1))
      // The bending plane is undefined on a straight arm.
      const rot = Math.sin(elbow) < 1e-4 ? (prev?.rot ?? 0) : Math.atan2(-sign * fore.x, fore.z)
      const a: Measured = { flex, abd, rot, elbow }
      if (index && little) {
        // Unwind the elbow before decomposing the palm in the engine's Y-Z-X order.
        const local = (v: Vector3) => inUpper(v).applyAxisAngle(Y, sign * rot).applyAxisAngle(X, elbow)
        const palm = unit(inChest(wrist, index).add(inChest(wrist, little)))
        const down = local(palm), thumb = local(inChest(little, index))
        const across = unit(thumb.cross(down)), ahead = across.clone().cross(down).negate()
        a.pronation = -sign * Math.atan2(-across.z, across.x)
        a.wrist = -sign * Math.asin(clamp(across.y, -1, 1))
        a.deviation = -Math.atan2(-ahead.y, -down.y)
      }
      return a
    }
    // Calibrate once, including files whose pelvis bone has a non-anatomical local basis.
    if (!axes) {
      const left = l.thigh && r.thigh ? unit(pos(l.thigh).sub(pos(r.thigh))) : x
      const front = unit(left.clone().cross(pos(spine ?? neck).sub(pos(hip))))
      const basis = new Matrix4().makeBasis(left, front.clone().cross(left), front)
      axes = orientation(hip).invert().multiply(new Quaternion().setFromRotationMatrix(basis))
    }
    const pelvis = orientation(hip).multiply(axes).invert(), torso = orientation(chest)
    const rise = ({ shoulder, elbow, wrist }: typeof l) => {
      const length = pos(shoulder).distanceTo(pos(elbow)) + pos(elbow).distanceTo(pos(wrist))
      return 1 + pos(wrist).sub(pos(shoulder)).dot(unit(pos(neck).sub(pos(hip)))) / length
    }
    const reach = ({ shoulder, clavicle }: typeof l) => clavicle
      ? unit(pos(shoulder).sub(pos(clavicle))).applyQuaternion(torso.clone().invert()) : new Vector3()
    out.push({
      l: arm(l, out.at(-1)?.l), r: arm(r, out.at(-1)?.r),
      chest: pelvis.clone().multiply(torso), head: pelvis.multiply(orientation(head)),
      rise: { l: rise(l), r: rise(r) }, reach: { l: reach(l), r: reach(r) },
    })
  }
  return out
}
