// The eye: a shaded white, and a wet dome that draws the iris where the view ray meets it after refraction.
import * as THREE from 'three/webgpu'
import { atan, cameraPosition, float, mix, mx_noise_float, normalLocal, positionLocal, refract, smoothstep, step, uniform, vec2, vec3 } from 'three/tsl'

export function eyeMaterials() {
  const left = uniform(new THREE.Vector3()), right = uniform(new THREE.Vector3())
  const centre = mix(right, left, step(0, positionLocal.x))
  const iris = uniform(new THREE.Color(0x3a2314))
  const lid = uniform(5) // height of the upper lid margin above the eyeball centre, mm
  const local = positionLocal.sub(centre).mul(1000) // millimetres from the eyeball centre

  // The upper lid throws its shadow on the globe, and the globe turns away into the corners.
  const lidShade = () => smoothstep(lid.add(0.3), lid.sub(4.5), local.y).mul(0.6).add(0.4)
  const white = () => {
    const corner = smoothstep(4, 11, local.x.abs())
    const veins = smoothstep(0.45, 0.62, mx_noise_float(local.mul(vec3(0.5, 1.6, 0.7))).abs()).mul(corner)
    const base = mix(vec3(0.48, 0.43, 0.4), vec3(0.27, 0.15, 0.13), corner)
    return mix(base, vec3(0.3, 0.07, 0.055), veins.mul(0.25)).mul(lidShade())
  }

  const sclera = new THREE.MeshPhysicalNodeMaterial()
  sclera.colorNode = white()
  sclera.roughness = 0.22

  const cornea = new THREE.MeshPhysicalNodeMaterial()
  const view = positionLocal.sub(cameraPosition).normalize()
  const bent = refract(view, normalLocal.normalize(), float(1 / 1.376))
  // Walk the refracted ray to the plane of the iris, 10.2 mm ahead of the centre.
  const travel = float(10.2).sub(local.z).div(bent.z.min(-0.2))
  const onEye = vec2(local.x.add(bent.x.mul(travel)), local.y.add(bent.y.mul(travel)))
  const r = onEye.length()
  const angle = atan(onEye.y, onEye.x)
  const fibres = mx_noise_float(vec3(angle.mul(14), r.mul(0.9), 0)).mul(0.45).add(mx_noise_float(vec3(angle.mul(31), r.mul(2.4), 3)).mul(0.3))
  const collar = smoothstep(3.4, 2.0, r)
  const ring = smoothstep(4.2, 5.4, r)
  const tint = iris.mul(fibres.add(1)).mul(mix(float(1), float(1.7), collar)).mul(ring.mul(-0.75).add(1))
  const pupil = smoothstep(1.95, 1.65, r)
  const inside = mix(tint, vec3(0.004), pupil).mul(lidShade())
  cornea.colorNode = mix(inside, white(), smoothstep(5.2, 5.7, r))
  cornea.roughness = 0.6
  cornea.clearcoat = 1
  cornea.clearcoatRoughness = 0.03
  cornea.ior = 1.376
  return { sclera, cornea, left, right, iris, lid }
}
