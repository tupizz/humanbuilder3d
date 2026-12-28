/** The bones of the first person in a scene as lines in the picture, for the loading. Used by site/media.ts alone. */
import * as THREE from 'three/webgpu'

export interface Figure { width: number; height: number; top: number; feet: number; bones: string }
export function bonesOf(scene: THREE.Object3D, camera: THREE.Camera, { clientWidth: width, clientHeight: height }: HTMLCanvasElement): Figure {
  const place = new THREE.Vector3(), lines: string[] = [], show = (n: number) => n.toFixed(1)
  const at = (p: THREE.Vector3) => { p.project(camera); return [((p.x + 1) / 2) * width, ((1 - p.y) / 2) * height] as const }
  let mesh: THREE.SkinnedMesh | undefined, crown = 0
  scene.updateMatrixWorld(true)
  scene.traverse((o) => {
    if (!(o instanceof THREE.SkinnedMesh)) return
    mesh ??= o
    o.geometry.computeBoundingBox()
    crown = Math.max(crown, o.geometry.boundingBox!.max.y)
  })
  const { bones } = mesh!.skeleton
  for (const bone of bones) {
    const parent = bone.parent as THREE.Bone | null
    // eyes and jaw hang on the head, which is drawn round below
    if (!parent?.isBone || !bones.includes(parent) || parent === bones[0] || parent.name === 'head') continue
    const [ax, ay] = at(parent.getWorldPosition(place)), [bx, by] = at(bone.getWorldPosition(place))
    if (Math.hypot(ax - bx, ay - by) > 1) lines.push(`M${show(ax)} ${show(ay)}L${show(bx)} ${show(by)}`)
  }
  const head = bones.find((b) => b.name === 'head')!.getWorldPosition(new THREE.Vector3()), tall = 0.115, [cx, cy] = at(place.set(head.x, crown - tall, head.z + 0.02)), ry = Math.abs(at(place.set(head.x, crown, head.z + 0.02))[1] - cy), rx = ry * 0.76
  lines.push(`M${show(cx - rx)} ${show(cy)}a${show(rx)} ${show(ry)} 0 1 1 ${show(2 * rx)} 0a${show(rx)} ${show(ry)} 0 1 1 ${show(-2 * rx)} 0`)
  return { width, height, top: at(place.set(0, crown, 0))[1], feet: at(place.set(0, 0, 0))[1], bones: lines.join('') }
}
