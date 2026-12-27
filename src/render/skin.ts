// Skin in TSL: light wraps under the surface, two layers of shine, pores, stubble.
import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, diffuseColor, float, mix, mx_noise_float, mx_worley_noise_float, normalView, positionGeometry, positionViewDirection, positionWorld, smoothstep, step, uniform, atan, vec2, vec3, bumpMap } from 'three/tsl'


class SkinLightingModel extends THREE.PhysicalLightingModel {
  constructor() {
    super(true)
  }

  direct(light: Parameters<THREE.PhysicalLightingModel['direct']>[0], builder: THREE.NodeBuilder) {
    const { lightDirection, lightColor, reflectedLight } = light as unknown as { lightDirection: THREE.Node<'vec3'>; lightColor: THREE.Node<'vec3'>; reflectedLight: { directDiffuse: THREE.Node<'vec3'> } }
    super.direct(light, builder)
    const nl = normalView.dot(lightDirection)
    // Red travels furthest below the surface, so the shade line turns warm instead of grey.
    const wrap = vec3(0.17, 0.09, 0.05)
    const soft = vec3(nl).add(wrap).div(wrap.add(1)).clamp(0, 1).pow(vec3(1.25))
    const scattered = soft.sub(nl.clamp(0, 1)).max(0)
    const through = positionViewDirection.dot(lightDirection.negate()).clamp(0, 1).pow(3).add(nl.negate().clamp(0, 1).mul(0.35))
    const blood = vec3(0.9, 0.22, 0.1).mul(attribute<'vec4'>('marks', 'vec4').y).mul(through).mul(0.35)
    reflectedLight.directDiffuse.addAssign(lightColor.mul(diffuseColor.rgb).mul(scattered.add(blood)).mul(1 / Math.PI))
  }
}

export class SkinMaterial extends THREE.MeshPhysicalNodeMaterial {
  setupLightingModel() {
    return new SkinLightingModel()
  }
}

// Sky from above and light bounced off the floor, so the side away from the lamp keeps its form.
export const bounceLight = () => new THREE.HemisphereLight(0xcfd9ea, 0x9a8774, 0.9)

export function skinMaterial() {
  const material = new SkinMaterial()
  const hair = uniform(new THREE.Color(0x201510))
  // A person's own dark marks: x, y, z and radius in metres; radius 0 is none.
  const moles = Array.from({ length: 5 }, () => uniform(new THREE.Vector4()))
  const p = positionGeometry // the rest pose, so nothing swims when the body moves
  // Lines of age: the head frame's origin with how old the skin is, and the outer corner of the left eye.
  const frame = uniform(new THREE.Vector4()), corner = uniform(new THREE.Vector3())
  const q = p.sub(frame.xyz)
  const waver = mx_noise_float(q.mul(130)).mul(1.6)
  const line = (phase: THREE.Node<'float'>) => smoothstep(0.82, 1.0, phase.add(waver).sin())
  const forehead = line(q.y.mul(700)).mul(smoothstep(0.04, 0.055, q.y)).mul(smoothstep(0.092, 0.075, q.y))
    .mul(smoothstep(0.055, 0.03, q.x.abs())).mul(smoothstep(0.05, 0.075, q.z))
  const from = vec2(q.x.abs().sub(corner.x), q.y.sub(corner.y))
  const crow = line(atan(from.y, from.x).mul(14)).mul(smoothstep(0.003, 0.007, from.length())).mul(smoothstep(0.022, 0.012, from.length()))
    .mul(smoothstep(-0.002, 0.003, from.x)).mul(smoothstep(0.03, 0.05, q.z))
  const wrinkle = forehead.add(crow).mul(frame.w)
  // stubble, thin, cavity, lip in one attribute: WebGPU allows eight vertex buffers
  const masks = attribute<'vec4'>('marks', 'vec4')
  const stubble = masks.x, cavity = masks.z
  const albedo = attribute<'vec3'>('color', 'vec3')

  // Pores and hair dots are smaller than a pixel from afar: fade them out before they shimmer.
  const close = smoothstep(0.9, 0.35, cameraPosition.distance(positionWorld))
  const mottle = mx_noise_float(p.mul(520)).mul(0.04).add(mx_noise_float(p.mul(220)).mul(0.045)).add(mx_noise_float(p.mul(60)).mul(0.05))
  const flush = mx_noise_float(p.mul(130)).mul(0.05).add(mx_noise_float(p.mul(45)).mul(0.05))
  const ragged = mx_noise_float(p.mul(1400)).mul(0.00035)
  const mole = moles.reduce<THREE.Node<'float'>>((sum, m) => sum.max(smoothstep(m.w, m.w.mul(0.45), p.distance(m.xyz).add(ragged)).mul(step(0.00001, m.w))), float(0))
  // Follicles sit unevenly: the cells are bent by noise and differ in strength.
  const bend = vec3(mx_noise_float(p.mul(400)), mx_noise_float(p.mul(400).add(7)), mx_noise_float(p.mul(400).add(13)))
  const dots = smoothstep(0.6, 0.15, mx_worley_noise_float(p.mul(1700).add(bend))).mul(mx_noise_float(p.mul(300)).add(0.9).clamp(0, 1))
  const cover = mix(float(0.4), dots.mul(0.65).add(0.15), close)
  const pore = smoothstep(0.0, 0.5, mx_worley_noise_float(p.mul(620).add(bend.mul(0.6))))
  const skin = albedo
    .mul(vec3(mottle.add(1).add(flush), mottle.add(1).sub(flush.mul(0.5)), mottle.add(1).sub(flush.mul(0.3))))
    .mul(float(1).sub(pore.oneMinus().mul(close).mul(0.1)))
  material.colorNode = mix(skin.mul(mole.mul(-0.6).add(1)), hair, stubble.mul(cover).mul(0.75)).mul(cavity.mul(-0.3).add(1))

  const relief = pore.add(mx_noise_float(p.mul(320)).mul(0.5)).add(mole.mul(0.8))
  const stipple = dots.mul(stubble).mul(-0.35)
  // Lips carry fine upright furrows in place of pores.
  const lip = masks.w
  const furrow = mx_noise_float(p.mul(vec3(1500, 220, 220))).abs().mul(1.4)
  material.normalNode = bumpMap(mix(relief.add(stipple), furrow, lip).mul(close).sub(wrinkle.mul(2.2)), float(0.8))

  material.roughnessNode = float(0.56).add(mx_noise_float(p.mul(90)).mul(0.12)).add(stubble.mul(0.2)).sub(lip.mul(0.16)).add(pore.oneMinus().mul(0.1))
  material.clearcoatNode = float(0.07).mul(cavity.oneMinus()).mul(stubble.oneMinus())
  material.clearcoatRoughnessNode = float(0.28)
  material.specularIntensityNode = cavity.mul(-0.8).add(1)
  material.ior = 1.4
  material.aoNode = cavity.mul(-0.5).add(1)
  return { material, hair, moles, frame, corner }
}
