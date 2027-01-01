/** The bones of the first person in a scene as lines in the picture, for the loading. Used by site/media.ts alone. */
import * as THREE from 'three/webgpu'

export interface Figure { width: number; height: number; /** where the hair ends, for the picture that rises */ hair: number; /** the crown of the head: the height of the person */ top: number; feet: number; bones: string }
type Point = readonly [number, number]
/** `free` is the part of the canvas that the picture shows, if not all of it. */
export function bonesOf(scene: THREE.Object3D, camera: THREE.Camera, { clientWidth: width, clientHeight: tall }: HTMLCanvasElement, { y: down, height } = { y: 0, height: tall }): Figure {
  const place = new THREE.Vector3(), lines: string[] = [], show = (n: number) => n.toFixed(1)
  const at = (p: THREE.Vector3): Point => { p.project(camera); return [((p.x + 1) / 2) * width, ((1 - p.y) / 2) * tall - down] }
  const line = (a: Point, b: Point) => void (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1 && lines.push(`M${a.map(show).join(' ')}L${b.map(show).join(' ')}`))
  const skins: THREE.SkinnedMesh[] = [], hairs: THREE.SkinnedMesh[] = []
  scene.updateMatrixWorld(true)
  scene.traverse((o) => { if (o instanceof THREE.SkinnedMesh) (o.name.startsWith('hair') ? hairs : skins).push(o) })
  const { bones } = skins[0].skeleton, of = (name: string) => at(bones.find((b) => b.name === name)!.getWorldPosition(place))

  // the head is an oval in the skin above the chin, wherever it is turned: what is around all of it stands beside a narrow head
  const pointsOf = (all: THREE.SkinnedMesh[]) => all.flatMap((skin) => Array.from({ length: skin.geometry.getAttribute('position').count }, (_, i) => skin.localToWorld(skin.getVertexPosition(i, new THREE.Vector3()))))
  const high = pointsOf(skins), hair = pointsOf(hairs).reduce((least, p) => Math.min(least, at(p)[1]), Infinity)
  const crown = high.reduce((most, { y }) => Math.max(most, y), 0), seen = high.filter(({ y }) => y > crown - 0.2).map(at)
  const [left, right, top, chin] = [0, 0, 1, 1].map((axis, i) => (i % 2 ? Math.max : Math.min)(...seen.map((p) => p[axis]).reduce(([low, most], v) => [Math.min(low, v), Math.max(most, v)], [Infinity, -Infinity])))
  const cx = (left + right) / 2, cy = (top + chin) / 2, rx = ((right - left) / 2) * 0.93, ry = ((chin - top) / 2) * 0.98
  lines.push(`M${show(left)} ${show(cy)}a${show(rx)} ${show(ry)} 0 1 1 ${show(2 * rx)} 0a${show(rx)} ${show(ry)} 0 1 1 ${show(-2 * rx)} 0`)

  // the collar bones leave the spine together, and the neck ends under the skull
  const inner = [of('clavicle_l'), of('clavicle_r')], collar: Point = [(inner[0][0] + inner[1][0]) / 2, (inner[0][1] + inner[1][1]) / 2]
  for (const side of ['l', 'r']) line(collar, of(`upperarm_${side}`))
  const neck = of('head'), out = (t: number) => ((collar[0] + (neck[0] - collar[0]) * t - cx) / rx) ** 2 + ((collar[1] + (neck[1] - collar[1]) * t - cy) / ry) ** 2 > 1
  let t = 0
  while (t < 1 && out(t)) t += 0.01
  line(collar, [collar[0] + (neck[0] - collar[0]) * t, collar[1] + (neck[1] - collar[1]) * t])
  const spine = bones.find((b) => b.name === 'clavicle_l')!.parent!.name
  line(of(spine), collar)
  for (const bone of bones) {
    const parent = bone.parent as THREE.Bone | null
    // eyes and jaw hang on the head; collar and neck are drawn above
    if (!parent?.isBone || !bones.includes(parent) || parent === bones[0] || parent.name === 'head' || /^(clavicle|scapula|shoulder_half|neck|head)/.test(bone.name) || /^upperarm_[lr]$/.test(bone.name)) continue
    line(of(parent.name), of(bone.name))
  }
  const crest = at(place.set(0, crown, 0))[1]
  return { width, height, hair: Math.min(hair, crest), top: crest, feet: at(place.set(0, 0, 0))[1], bones: lines.join('') }
}
