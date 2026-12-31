import * as THREE from 'three/webgpu'
import { folding } from '../../src/render/bodyMesh.ts'

type Sample = [number, number, number, number, number]
const patches: Record<string, Sample[]> = {
  mustache: [[-20, -4, 9, 14, 0], [4, 20, 9, 14, 0]],
  chin: [[-16, 16, -34, -23, -4]],
  jaw: [[31, 48, -19, -5, -22]],
}

// Keep every strand's opacity, screen-space width, depth and sampling. A pixel
// of white seen through black hair measures transmission even for a gray beard.
function isolate(subject: THREE.Object3D, page: boolean) {
  const face = subject.getObjectByName('face')
  const flat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })
  const cards: THREE.MeshBasicMaterial[] = []
  subject.traverse(obj => {
    if (!(obj as THREE.Mesh).isMesh) return
    const mesh = obj as THREE.Mesh
    if (page && mesh.name !== 'hair-beard' && !mesh.geometry.getAttribute('liveOffset')) {
      mesh.visible = false
      return
    }
    function mask(m: THREE.Material) {
      if (page) {
        const hair = mesh.name === 'hair-beard'
        const node = m as THREE.MeshStandardNodeMaterial
        const basic = new THREE.MeshBasicNodeMaterial({ color: hair ? 0 : 0xffffff, side: m.side })
        basic.positionNode = node.positionNode ?? null
        if (hair) {
          basic.opacityNode = node.opacityNode
          basic.alphaToCoverage = m.alphaToCoverage
          basic.transparent = m.transparent
          basic.depthWrite = m.depthWrite
        }
        return hair ? basic : folding(basic)
      }
      if (!page && (mesh.parent === face || mesh === face) && /^(Hair|Beard)/.test(m.name)) {
        const src = m as THREE.MeshStandardMaterial
        const black = new THREE.MeshBasicMaterial({
          map: src.map, color: 0, side: src.side, alphaTest: src.alphaTest,
          transparent: src.transparent, opacity: src.opacity, depthWrite: src.depthWrite,
          vertexColors: src.vertexColors,
        })
        cards.push(black)
        return black
      }
      return flat
    }
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(mask) : mask(mesh.material)
  })
  return cards
}

export async function visibleSkin(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera,
  subjects: THREE.Object3D[], mouth: THREE.Vector3, turn: THREE.Quaternion, frame: (view: string) => void, sweep: boolean) {
  const { width, height } = renderer.domElement
  for (const child of scene.children) if (!subjects.includes(child)) child.visible = false
  scene.backgroundNode = null
  scene.background = new THREE.Color(0xffffff)
  scene.environment = null
  renderer.toneMapping = THREE.NoToneMapping
  renderer.shadowMap.enabled = false
  const target = new THREE.RenderTarget(width, height, { samples: 4 })
  const cards = subjects.map((subject, i) => isolate(subject, i === 0))
  const rows = []
  for (const view of ['beard', 'face', 'far']) {
    frame(view)
    camera.updateMatrixWorld()
    const project = (x: number, y: number, z: number) => {
      const p = new THREE.Vector3(x, y, z).multiplyScalar(0.001).applyQuaternion(turn).add(mouth).project(camera)
      return [Math.round((1 + p.x) * width / 2), Math.round((1 + p.y) * height / 2)]
    }
    const zones = Object.entries(patches).map(([region, rects]) => ({
      region,
      boxes: rects.map(([left, right, bottom, top, z]) => {
        const [x0, y0] = project(left, bottom, z), [x1, y1] = project(right, top, z)
        if (x0 < 0 || x1 > width || y0 < 0 || y1 > height || x0 >= x1 || y0 >= y1) throw new Error('Sample outside view')
        return [x0, y0, x1, y1]
      }),
    }))
    for (const [index, subject] of subjects.entries()) {
      for (const other of subjects) other.visible = subject === other
      if (sweep && index === 2) continue
      const variants = sweep && index === 1 ? [
        ...[0.32, 0.22, 0.12, 0.05].map(cutoff => ({ cutoff, opacity: 1 })),
        ...[0.45, 0.6, 0.75, 1].map(opacity => ({ cutoff: 0, opacity })),
      ] : [undefined]
      for (const setting of variants) {
        if (setting) for (const m of cards[index]) {
          m.alphaTest = setting.cutoff
          m.opacity = setting.opacity
          m.transparent = setting.cutoff === 0
          m.depthWrite = !m.transparent
          m.needsUpdate = true
        }
        renderer.setRenderTarget(target)
        renderer.render(scene, camera)
        const data = await renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height)
        const scores = zones.map(({ region, boxes }) => {
          let n = 0, sum = 0
          for (const [x0, y0, x1, y1] of boxes) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
            sum += data[4 * (y * width + x)]
            n++
          }
          return { region, boxes, n, skin: sum / n / 2.55 }
        })
        rows.push({ view, source: ['page', 'before', 'now'][index], ...setting, scores, skin: scores.reduce((a, b) => a + b.skin, 0) / scores.length })
      }
    }
  }
  renderer.setRenderTarget(null)
  target.dispose()
  return rows
}
