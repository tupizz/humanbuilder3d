/**
 * node tools/export/walk.ts
 * Compare out/before/stand.glb with out/pr/stand.glb. Draw the actual skinned
 * triangles on the CPU, with flat lighting and no textures. The grid is fixed
 * to the ground, the camera tracks the distance recorded in each walk clip.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { forward } from '../../src/body/pose.ts'
import { restJoints } from '../../src/body/rig.ts'
import { bone } from '../../src/body/skeleton.ts'
import { personOf, readCharacter } from '../../src/character/character.ts'
import { cc0Walk } from '../../src/motion/moves.ts'
import { createRig } from '../../src/motion/solver.ts'
import { measure } from '../../src/person/measure.ts'

// --page takes the names produced by wardrobe.ts and never reads out/before.
if (process.argv[2] === '--page') {
  const { comparePage } = await import('./page.ts')
  await comparePage(process.argv.slice(3), true)
  process.exit(0)
}

const hz = 60, cycles = 3
const sheet = readCharacter(readFileSync('out/pr/stand.character.json', 'utf8'))
const person = personOf(sheet), m = measure(person), rest = restJoints(m)
const gait = JSON.parse(readFileSync('src/motion/real/data/gait.json', 'utf8'))
const raw = cc0Walk(createRig(m), person, gait, sheet.move?.name === 'walk' ? sheet.move.speed : undefined)
const reference: { right: number; left: number; planted: boolean }[] = []
let down = false
for (let frame = 0; frame < 14 * hz; frame++) {
  const f = raw.advance(1 / hz), lands = f.contact.l && !down
  down = f.contact.l
  if (frame < 4 * hz || (!lands && !reference.length)) continue
  const { position } = forward(rest, f.pose)
  reference.push({ right: position[bone('ball_r')][2], left: position[bone('ball_l')][2], planted: f.contact.r })
  if (lands && reference.length > 1) break
}
const steps = reference.length - 1
if (steps <= 0) throw new Error('No reference stride.')

const width = 1120, height = 382, mid = width / 2, floor = Math.round(height * 0.78)
const scale = width / 1.35, depth = new Float32Array(width * height)
const rgb = Buffer.alloc(2 * height * width * 3)
const point = new THREE.Vector3()

/** Orthographic right side view. Write only the closest surface of each shoe and trouser leg. */
function draw(mesh: THREE.SkinnedMesh, offset: number) {
  const index = mesh.geometry.index!, count = mesh.geometry.attributes.position.count
  const coords = new Float32Array(3 * count)
  const color = (mesh.material as THREE.MeshStandardMaterial).color.clone().convertLinearToSRGB()
  for (let v = 0; v < count; v++) {
    mesh.getVertexPosition(v, point).applyMatrix4(mesh.matrixWorld)
    coords[v * 3] = mid + point.z * scale
    coords[v * 3 + 1] = floor - (point.y + point.x * 0.12) * scale
    coords[v * 3 + 2] = (point.x - point.y * 0.12) * scale
  }
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i) * 3, b = index.getX(i + 1) * 3, c = index.getX(i + 2) * 3
    const x = coords[a], y = coords[a + 1], z = coords[a + 2]
    const from = Math.max(0, Math.ceil(Math.min(y, coords[b + 1], coords[c + 1])))
    const to = Math.min(height - 1, Math.floor(Math.max(y, coords[b + 1], coords[c + 1])))
    if (from > to) continue
    const low = Math.max(0, Math.ceil(Math.min(x, coords[b], coords[c])))
    const high = Math.min(width - 1, Math.floor(Math.max(x, coords[b], coords[c])))
    const bx = coords[b] - x, by = coords[b + 1] - y, bz = coords[b + 2] - z
    const cx = coords[c] - x, cy = coords[c + 1] - y, cz = coords[c + 2] - z
    const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx
    if (Math.abs(nz) < 1e-6) continue
    const light = 0.54 + 0.46 * Math.max(0, Math.sign(nz) * (nz + 0.9 * ny - 0.4 * nx) / Math.hypot(nx, ny, nz) / 1.4)
    for (let row = from; row <= to; row++) for (let col = low; col <= high; col++) {
      const u = ((col - x) * cy - (row - y) * cx) / nz, v = ((row - y) * bx - (col - x) * by) / nz
      if (u < 0 || v < 0 || u + v > 1) continue
      const p = row * width + col, d = z + bz * u + cz * v
      if (d >= depth[p]) continue
      depth[p] = d
      const k = offset + p * 3
      rgb[k] = 255 * light * color.r
      rgb[k + 1] = 255 * light * color.g
      rgb[k + 2] = 255 * light * color.b
    }
  }
}

async function load(folder: string, offset: number) {
  const bytes = readFileSync('out/' + folder + '/stand.glb')
  const loader = new GLTFLoader()
  loader.register(() => ({ name: 'geometryOnly', loadTexture: async () => new THREE.Texture() }))
  const { scene, animations, parser } = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  const clip = animations.find(a => a.name === 'walk')!
  const metres = parser.json.animations[animations.indexOf(clip)].extras.metres as number
  if (Math.round(clip.duration * hz) !== steps || !(metres > 0)) throw new Error('Different walk.')
  const mixer = new THREE.AnimationMixer(scene)
  mixer.clipAction(clip).play()
  const meshes: THREE.SkinnedMesh[] = []
  for (const part of ['bottom', 'shoes']) scene.getObjectByName(part)!.traverse(o => {
    if (o instanceof THREE.SkinnedMesh) meshes.push(o)
  })
  if (meshes.length < 3) throw new Error('Missing clothing or shoes.')
  return (frame: number) => {
    const travel = metres * frame / steps
    mixer.setTime(frame % steps / hz)
    scene.updateMatrixWorld(true)
    depth.fill(Infinity)
    for (let col = 0; col < width; col++) {
      const mark = ((col - mid) / scale + travel) * 10
      const line = Math.abs(mark - Math.round(mark)) < 0.014
      for (let row = 0; row < height; row++) {
        const k = offset + 3 * (row * width + col)
        const shade = row < 3 ? 44 : row < floor - 27 ? 234 : line ? 118 : row === floor ? 159 : 208
        rgb[k] = shade
        rgb[k + 1] = shade + 3
        rgb[k + 2] = shade + 7
      }
    }
    for (const mesh of meshes) draw(mesh, offset)
    const right = scene.getObjectByName('ball_r')!.getWorldPosition(point).z + travel
    const left = scene.getObjectByName('ball_l')!.getWorldPosition(point).z + travel
    return { right, left }
  }
}

const before = await load('before', 0), after = await load('pr', height * width * 3)
const speeds = ['frame,second,cycle,tick,contact_r,raw_r_m_s,before_r_m_s,after_r_m_s,raw_l_m_s,before_l_m_s,after_l_m_s']
mkdirSync('out/walk', { recursive: true })
let prev = [before(0), after(0)]
for (let i = 0; i <= cycles * steps; i++) {
  const now = [before(i), after(i)]
  const tick = i === 0 ? 0 : (i - 1) % steps + 1
  if (i) {
    const velocities = (['right', 'left'] as const).flatMap(foot => [
      (reference[tick][foot] - reference[tick - 1][foot]) * hz,
      ...now.map((p, k) => (p[foot] - prev[k][foot]) * hz),
    ])
    speeds.push([i, (i / hz).toFixed(6), Math.ceil(i / steps), tick, +(reference[tick].planted && reference[tick - 1].planted), ...velocities.map(v => v.toFixed(6))].join(','))
  }
  prev = now
  // Last ten frames through the seam. Highlight the contact interval at the bottom of each panel.
  for (const panel of [0, 1]) {
    const active = tick > steps - 10 && reference[tick].planted
    for (let x = 0; x < Math.round(tick / steps * width); x++) for (let y = height - 9; y < height; y++) {
      const k = ((panel * height + y) * width + x) * 3
      rgb[k] = active ? 224 : 38
      rgb[k + 1] = active ? 102 : 119
      rgb[k + 2] = active ? 36 : 151
    }
  }
  writeFileSync('out/walk/' + String(i).padStart(3, '0') + '.ppm', Buffer.concat([Buffer.from(`P6\n${width} ${height * 2}\n255\n`), rgb]))
}
writeFileSync('out/pr/walk.csv', speeds.join('\n') + '\n')
const filters = ['scale=560:382', ...['Before', 'Current'].map((label, i) =>
  `drawtext=text='${label}   /   1/3 speed':fontsize=14:fontcolor=0x253947:box=1:boxcolor=white@0.94:boxborderw=5:x=14:y=${12 + 191 * i}`)]
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-threads', '1', '-framerate', '20', '-i', 'out/walk/%03d.ppm',
  '-frames:v', String(cycles * steps + 1), '-vf', filters.join(','), '-c:v', 'libx264', '-threads', '3', '-pix_fmt', 'yuv420p', '-crf', '15', 'out/pr/walk.mp4'])
console.log(steps, 'ticks per cycle,', cycles, 'cycles at one third speed.')
