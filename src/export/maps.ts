import { BONES } from '../body/skeleton.ts'

export type BoneMap = Record<string, string>

/** Keys are slots in the destination. Values are joint names in the GLB. */
export function boneMaps() {
  const unity: BoneMap = {}, godot: BoneMap = {}, unreal: BoneMap = {}, blender: BoneMap = {}
  const trunk: BoneMap = { pelvis: 'Hips', spine_01: 'Spine', spine_02: 'Chest', spine_03: 'UpperChest', neck_01: 'Neck', head: 'Head', jaw: 'Jaw' }
  const limb: BoneMap = { clavicle: 'Shoulder', upperarm: 'UpperArm', lowerarm: 'LowerArm', hand: 'Hand', eye: 'Eye', thigh: 'UpperLeg', calf: 'LowerLeg', foot: 'Foot', ball: 'Toes' }
  const fingers: BoneMap = { thumb: 'Thumb', index: 'Index', middle: 'Middle', ring: 'Ring', pinky: 'Little' }
  for (const name of BONES) {
    const match = /^(.+)_([lr])$/.exec(name), part = match?.[1] ?? name, side = match?.[2] === 'l' ? 'Left' : 'Right'
    blender[name.replace(/_([lr])$/, (_, s) => '.' + s.toUpperCase())] = name
    if (!/half|scapula|twist|eye|jaw|neck_02|metacarpal/.test(name)) unreal[name] = name
    if (name === 'root') godot.Root = name
    const slot = trunk[name] ?? (limb[part] && side + limb[part])
    if (slot) unity[slot] = godot[slot] = name
    const digit = /^(\w+)_(0[123]|metacarpal)$/.exec(part)
    if (!digit || !fingers[digit[1]]) continue
    const finger = side + fingers[digit[1]], joint = Number(digit[2]) - 1
    if (digit[2] === 'metacarpal') godot[finger + 'Metacarpal'] = name
    else {
      const phalanx = ['Proximal', 'Intermediate', 'Distal'][joint]
      unity[finger + phalanx] = name
      godot[finger + (digit[1] === 'thumb' ? ['Metacarpal', 'Proximal', 'Distal'][joint] : phalanx)] = name
    }
  }
  return { unity, unreal, godot, blender }
}
