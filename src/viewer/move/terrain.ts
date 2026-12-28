/** The floor under somebody moving: its levels and stairs, and lines across it so that travel is seen. */
import * as THREE from 'three/webgpu'
import type { Flight } from '../../motion/terrain.ts'

export const SPACING = 0.5
const WIDTH = 1.6, FAR = 200

export function terrain(flights: () => readonly Flight[], ground: (x: number, z: number) => number) {
  const object = new THREE.Group()
  const floor = new THREE.MeshStandardNodeMaterial({ color: 0x8f8b85, roughness: 0.95 })
  // the steps are open sheets: they have to stop the light with the side it falls on, or the shadow of a leg goes through them
  floor.shadowSide = THREE.FrontSide
  const line = new THREE.MeshBasicNodeMaterial({ color: 0x6f6b66 })
  const slab = new THREE.Mesh(new THREE.BufferGeometry(), floor)
  slab.receiveShadow = slab.castShadow = true
  // behind the risers of a climb: the treads let the light through, and the shadow of a leg would lie there in pieces
  const backs = new THREE.Mesh(new THREE.BufferGeometry(), floor)
  slab.frustumCulled = backs.frustumCulled = false
  const stripe = new THREE.PlaneGeometry(1.5, 0.008).rotateX(-Math.PI / 2)
  const marks = Array.from({ length: 24 }, () => new THREE.Mesh(stripe, line))
  object.add(slab, backs, ...marks)

  let built = -1
  // stairs are only taken straight ahead here, so the floor is a profile along z
  const build = () => {
    const edges = flights().flatMap((f) => Array.from({ length: f.count }, (_, k) => f.z + k * f.tread)).sort((a, b) => a - b)
    const stops = [-FAR, ...edges, FAR]
    const seen: number[] = [], behind: number[] = []
    const quad = (points: number[], a: number[], b: number[], c: number[], d: number[]) => points.push(...a, ...b, ...c, ...a, ...c, ...d)
    const w = WIDTH / 2
    let before: number | undefined
    for (let i = 0; i < stops.length - 1; i++) {
      const from = stops[i], to = stops[i + 1]
      const y = ground(0, (from + to) / 2)
      if (before !== undefined && y !== before) {
        if (y > before) quad(behind, [-w, before, from], [w, before, from], [w, y, from], [-w, y, from])
        else quad(seen, [w, before, from], [-w, before, from], [-w, y, from], [w, y, from])
      }
      quad(seen, [-w, y, from], [-w, y, to], [w, y, to], [w, y, from])
      before = y
    }
    for (const [mesh, points] of [[slab, seen], [backs, behind]] as const) {
      mesh.geometry.dispose()
      mesh.geometry = new THREE.BufferGeometry()
      mesh.geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
      mesh.geometry.computeVertexNormals()
      mesh.visible = points.length > 0
    }
  }

  return {
    object,
    update(z: number) {
      if (built !== flights().length) (build(), (built = flights().length))
      const first = Math.floor(z / SPACING) - marks.length / 2
      marks.forEach((mark, i) => {
        const at = (first + i) * SPACING
        mark.position.set(0, ground(0, at) + 0.0015, at)
      })
    },
    dispose() {
      slab.geometry.dispose()
      backs.geometry.dispose()
      stripe.dispose()
      floor.dispose()
      line.dispose()
    },
  }
}
