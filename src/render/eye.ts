// The eye: a shaded white, and a wet dome that draws the iris where the view ray meets it after refraction.
// Each eyeball is a mesh of its own with the centre at zero, so it can turn and be carried anywhere.
import * as THREE from 'three/webgpu'
import { atan, cameraPosition, float, mix, modelWorldMatrixInverse, mx_noise_float, normalLocal, normalWorld, positionLocal, positionWorld, reflect, refract, smoothstep, step, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { KEY, towards, turned } from './light.ts'

const turn = new THREE.Quaternion()
// The window an eye mirrors stands where the key does, lower so that the lid does not hide it.
const PANE = 24, paneAt = (turn: number, up: number) => turned(towards({ turn: KEY.turn + turn, up }))

export function eyeMaterials() {
  const iris = uniform(new THREE.Color(0x3a2314))
  const lid = uniform(5) // height of the upper lid margin above the eyeball centre, mm
  const plane = uniform(10.2) // how far the iris lies ahead of the eyeball centre, mm
  const local = positionLocal.mul(1000) // millimetres from the eyeball centre
  // The lids stay with the head while the eye turns under them.
  const up = uniform(new THREE.Vector3()).onObjectUpdate(({ object }, self) => self.value.set(0, 1, 0).applyQuaternion(turn.copy(object!.quaternion).invert()))
  const height = local.dot(up)
  const right = uniform(new THREE.Vector3()).onObjectUpdate(({ object }, self) => self.value.set(1, 0, 0).applyQuaternion(turn.copy(object!.quaternion).invert()))
  const aside = local.dot(right).abs()

  // The upper lid comes down towards both corners. It throws its shadow on the globe, which lies deep between the lids in the corners.
  const edge = lid.mul(aside.div(14.5).pow(2).oneMinus())
  const lidShade = () => smoothstep(edge.add(0.4), edge.sub(4.4), height).mul(0.86).add(0.14).mul(smoothstep(-7.5, -4, height).mul(0.25).add(0.75)).mul(smoothstep(4.5, 11, aside).mul(-0.78).add(1))
  const white = () => {
    // Pink is the light of the flesh at the corners of the lids, so it stays there when the eye turns.
    const corner = smoothstep(9, 12.5, aside)
    // A few thin branches that come in from the corners and are gone before the iris.
    const bend = mx_noise_float(local.mul(0.9)).mul(0.9)
    const branch = (scale: number, thin: number) => mx_noise_float(vec3(local.x.mul(0.16 * scale), local.y.add(bend).mul(0.62 * scale), scale)).abs().mul(thin).oneMinus().max(0)
    const veins = branch(1, 22).mul(0.75).add(branch(2.3, 16).mul(0.4)).mul(smoothstep(7.5, 11.5, local.x.abs()))
    const base = mix(vec3(0.38, 0.337, 0.295), vec3(0.27, 0.145, 0.115), corner)
    return mix(base, vec3(0.46, 0.13, 0.1), veins.mul(0.42)).mul(lidShade())
  }

  const sclera = new THREE.MeshPhysicalNodeMaterial()
  sclera.colorNode = white()
  sclera.roughness = 0.45
  sclera.clearcoat = 0.4
  sclera.clearcoatRoughness = 0.22

  const cornea = new THREE.MeshPhysicalNodeMaterial()
  const view = positionLocal.sub(modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz).normalize()
  const bent = refract(view, normalLocal.normalize(), float(1 / 1.376))
  // Walk the refracted ray to the plane of the iris.
  const travel = plane.sub(local.z).div(bent.z.min(-0.2))
  const onEye = vec2(local.x.add(bent.x.mul(travel)), local.y.add(bent.y.mul(travel)))
  const r = onEye.length()
  const angle = atan(onEye.y, onEye.x)
  // Threads run from the pupil outwards, parted here and there by darker gaps; a paler ruff lies round the pupil.
  const round = vec2(angle.cos(), angle.sin())
  const fibres = mx_noise_float(vec3(round.mul(9), r.mul(0.45))).mul(0.55).add(mx_noise_float(vec3(round.mul(21), r.mul(1.1).add(3))).mul(0.4))
  const gaps = smoothstep(0.25, 0.6, mx_noise_float(vec3(round.mul(4.5), r.mul(0.9).add(9)))).mul(smoothstep(2.4, 3.2, r))
  const ruff = smoothstep(3.3, 2.2, r.add(fibres.mul(0.5)))
  const ring = smoothstep(4.3, 5.5, r)
  const tint = iris.mul(fibres.add(1.05)).mul(mix(vec3(1), vec3(1.25, 1.17, 1.08), ruff)).mul(gaps.mul(-0.45).add(1)).mul(ring.mul(-0.88).add(1))
  const pupil = smoothstep(1.9, 1.66, r)
  const inside = mix(tint, vec3(0.0015), pupil).mul(lidShade())
  cornea.colorNode = mix(inside, white(), smoothstep(5.1, 5.95, r))
  cornea.roughness = 0.6
  cornea.clearcoat = 0.35
  cornea.clearcoatRoughness = 0.08
  cornea.ior = 1.376
  // The rough layer under the film would lay a grey veil over the pupil; the film mirrors the room, faintly.
  cornea.specularIntensity = 0.15
  // One window of the room, mirrored small and bright beside the pupil: without it an eye looks dry.
  const mirrored = reflect(positionWorld.sub(cameraPosition).normalize(), normalWorld)
  const ahead = mirrored.dot(paneAt(0, PANE)), across = mirrored.dot(paneAt(90, 0)).div(ahead.max(0.05)), along = mirrored.dot(paneAt(180, 90 - PANE)).div(ahead.max(0.05))
  // The film bends the window and blurs it: it has round corners and no hard edge.
  const off = across.abs().div(0.3).pow(3).add(along.abs().div(0.36).pow(3)).pow(1 / 3)
  const window = smoothstep(1.25, 0, off).mul(step(0.05, ahead)).mul(smoothstep(5.7, 5.2, r)).mul(smoothstep(edge.add(0.2), edge.sub(1.2), height))
  cornea.emissiveNode = vec3(1, 0.97, 0.92).mul(window).mul(1.3)
  // The shade under the lid is painted above. The map of shadows is read in front of the lashes: so close, it would break the edge of the lid into dots.
  sclera.receivedShadowPositionNode = cornea.receivedShadowPositionNode = positionWorld.add(normalWorld.mul(0.009))
  return { sclera, cornea, iris, lid, plane }
}
