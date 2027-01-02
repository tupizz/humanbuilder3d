/** The studio on pages that use it in their own way: the real three.js draws on a card in Node, and the shades are read from what the card was given. */
import { canvas, draws, picture, shows } from './testing.ts'
import * as THREE from 'three/webgpu'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { createStage, type Stage } from './stage.ts'

let stage: Stage, now = 0
beforeEach(async () => {
  stage = await createStage(canvas())
  draws.length = 0
})
afterEach(() => stage.dispose())
/** so many pictures of a sixtieth of a second */
const pictures = (many = 1) => { for (let i = 0; i < many; i++) picture((now += 1000 / 60)) }

test.each<[string, () => void]>([
  ['right after the studio is there', () => stage.renderer.render(stage.scene, stage.camera)],
  ['before every picture of the studio, for a mirror', () => {
    const mirror = new THREE.CubeCamera(0.1, 20, new THREE.CubeRenderTarget(64))
    stage.scene.add(mirror)
    stage.onFrame(() => mirror.update(stage.renderer, stage.scene))
  }],
  ['in a loop of its own', () => stage.renderer.setAnimationLoop(() => stage.renderer.render(stage.scene, stage.camera))],
])('a page may draw %s', (_, draw) => {
  const errors: string[] = [], attempt = (act: () => void) => { try { act() } catch (why) { errors.push(String(why)) } }
  attempt(draw)
  // a page that lives through its error has to see the pictures after it
  const reach = [1, 2, 3].map(() => {
    draws.length = 0
    attempt(pictures)
    return draws.some(({ page }) => page)
  })
  expect({ errors, reach }).toEqual({ errors: [], reach: [true, true, true] })
})

/** The dark under each heel and ball of the last picture: where it lies in the world and how strong it is, as the shader works it out from what the card was given. */
function shades(): { at: THREE.Vector3; strong: number }[] {
  const { copies, vertex, groups } = draws.findLast(({ count, vertex }) => count === 6 && /positionLocal = .*\[ instanceIndex \]/.test(vertex))!
  const name = (where: RegExp) => vertex.match(where)![1]
  const bound = (of: string) => { const [, binding, group] = vertex.match(new RegExp(`@binding\\( (\\d+) \\) @group\\( (\\d+) \\)\\s*var<uniform> ${of} `))!; return new Float32Array(groups[+group].find((e) => e.binding === +binding)!.resource.buffer!.data) }
  const at = bound(name(/positionLocal = vec3<f32>\( \( (\w+)\.value/)), strong = bound(name(/varyings\.\w+ = (\w+)\.value\[ instanceIndex \]\.x;/))
  // the matrix that takes the squares into the world, wherever it stands among the numbers of the object
  const wanted = name(/v_positionWorld = \( object\.(\w+) \*/), sizes: Record<string, [align: number, size: number]> = { 'f32': [1, 1], 'i32': [1, 1], 'u32': [1, 1], 'vec2<f32>': [2, 2], 'vec3<f32>': [4, 3], 'vec4<f32>': [4, 4], 'mat3x3<f32>': [4, 12], 'mat4x4<f32>': [4, 16] }
  let from = 0
  for (const [, member, type] of name(/struct objectStruct \{([^}]*)\}/).matchAll(/(\w+) : ([\w<>]+)/g)) {
    from = Math.ceil(from / sizes[type][0]) * sizes[type][0]
    if (member === wanted) break
    from += sizes[type][1]
  }
  const matrix = new THREE.Matrix4().fromArray(bound('object'), from)
  return Array.from({ length: copies }, (_, i) => ({ at: new THREE.Vector3().fromArray(at, i * 4).applyMatrix4(matrix), strong: strong[i * 4] }))
}
/** How strong the dark is around a place on the floor. */
const strongest = ({ x, z }: { x: number; z: number }) => Math.max(0, ...shades().filter(({ at }) => Math.hypot(at.x - x, at.z - z) < 0.3).map(({ strong }) => strong))
/** what a foot flat on the floor has */
const FULL = 0.85

const bare = () => new THREE.SkinnedMesh(new THREE.BoxGeometry(0.3, 1.7, 0.3), new THREE.MeshStandardNodeMaterial())
/** Somebody who stands flat on the floor, in a group of their own. */
function somebody(x = 0, z = 0, tall = 1.7) {
  const bones = Object.fromEntries(['root', 'pelvis', 'foot_l', 'ball_l', 'foot_r', 'ball_r', 'head'].map((name) => [name, Object.assign(new THREE.Bone(), { name })])), hips = tall * 0.55
  bones.root.add(bones.pelvis.add(bones.head, bones.foot_l.add(bones.ball_l), bones.foot_r.add(bones.ball_r)))
  bones.pelvis.position.y = hips
  bones.head.position.y = tall - hips
  bones.foot_l.position.set(0.1, 0.08 - hips, 0)
  bones.foot_r.position.set(-0.1, 0.08 - hips, 0)
  for (const ball of [bones.ball_l, bones.ball_r]) ball.position.set(0, -0.06, 0.13)
  const mesh = bare(), group = new THREE.Group().add(bones.root, mesh), { geometry } = mesh, many = geometry.attributes.position.count
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(4 * many), 4))
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Float32Array.from({ length: 4 * many }, (_, i) => +(i % 4 === 0)), 4))
  group.updateMatrixWorld(true)
  mesh.bind(new THREE.Skeleton(Object.values(bones)), new THREE.Matrix4())
  group.position.set(x, 0, z)
  return { group, mesh, bones }
}

test.each<[string, (mesh: THREE.SkinnedMesh) => void]>([
  ['a hidden body that has no bones yet', (mesh) => void (mesh.visible = false)],
  ['a hidden body with an empty skeleton', (mesh) => { mesh.visible = false; mesh.bind(new THREE.Skeleton([]), new THREE.Matrix4()) }],
])('%s stops nobody, and has its shades once it stands there', (_, waits) => {
  const there = somebody(-1), late = somebody(1), { skeleton } = late.mesh
  const mesh = bare()
  mesh.geometry = late.mesh.geometry
  waits(mesh)
  late.group.remove(late.mesh)
  late.group.add(mesh)
  stage.scene.add(there.group, late.group)
  pictures(2)
  expect(draws.some(({ page }) => page)).toBe(true)
  expect([strongest({ x: -1, z: 0 }), strongest({ x: 1, z: 0 })]).toEqual([expect.closeTo(FULL), 0])
  mesh.bind(skeleton, new THREE.Matrix4())
  mesh.visible = true
  pictures(2)
  expect(strongest({ x: 1, z: 0 })).toBeCloseTo(FULL)
})

test.each<[string, (scene: THREE.Scene) => void]>([
  ['stays as it is', () => {}],
  ['is turned', (scene) => void (scene.rotation.y = 1)],
  ['is moved to the side', (scene) => void (scene.position.x = -1)],
  ['is lowered', (scene) => void (scene.position.y = -0.5)],
  ['is turned, moved, tilted and made larger', (scene) => { scene.rotation.set(0.2, 2, 0.1); scene.position.set(0.4, 0.3, -1); scene.scale.setScalar(1.5) }],
])('the dark is under the soles when the scene %s', (_, move) => {
  const { group, bones } = somebody(1, 0.5)
  stage.scene.add(group)
  // stairs of the page hang in the scene as well: this foot is on the first step
  stage.floor.height = (x) => (x > 1 ? 0.17 : 0)
  bones.foot_l.position.y += 0.17
  move(stage.scene)
  pictures(2)
  const all = shades(), size = stage.scene.scale.x
  expect(all).toHaveLength(4)
  for (const [bone, high] of [[bones.foot_l, 0.08], [bones.ball_l, 0.02], [bones.foot_r, 0.08], [bones.ball_r, 0.02]] as const) {
    // the sole is under the bone, straight down for whoever stands in the scene
    const sole = bone.getWorldPosition(new THREE.Vector3()).addScaledVector(new THREE.Vector3().setFromMatrixColumn(stage.scene.matrixWorld, 1).normalize(), -high * size)
    const near = all.reduce((a, b) => (a.at.distanceTo(sole) < b.at.distanceTo(sole) ? a : b))
    // a heel reaches 3 cm behind its bone
    expect(near.at.distanceTo(sole) / size).toBeLessThan(0.035)
    expect(near.strong).toBeCloseTo(FULL)
  }
})

test('a group that hangs something on whoever comes, and takes it away when they go, may do so', () => {
  const crowd = new THREE.Group(), { group } = somebody(), tag = new THREE.Object3D()
  crowd.addEventListener('childadded', ({ child }) => void child.add(tag))
  crowd.addEventListener('childremoved', () => void tag.removeFromParent())
  stage.scene.add(crowd)
  crowd.add(group)
  pictures(2)
  expect(strongest(group.position)).toBeCloseTo(FULL)
  crowd.remove(group)
  pictures(2)
  expect(strongest(group.position)).toBe(0)
})

test('a hidden version with fewer bones does not take the shades of the one that is seen', () => {
  const { group, mesh, bones } = somebody(), far = mesh.clone()
  far.bind(new THREE.Skeleton([bones.root, bones.pelvis, bones.head]), new THREE.Matrix4())
  far.visible = false
  group.remove(mesh)
  group.add(far, mesh)
  stage.scene.add(group)
  pictures(2)
  expect(strongest(group.position)).toBeCloseTo(FULL)
})

test('somebody who is bound again in another rest pose stands on their new soles', () => {
  const { group, mesh, bones } = somebody()
  stage.scene.add(group)
  pictures(2)
  // shoes with a sole of 7 cm
  for (const foot of [bones.foot_l, bones.foot_r]) foot.position.y += 0.07
  group.updateMatrixWorld(true)
  mesh.bind(new THREE.Skeleton(mesh.skeleton.bones), new THREE.Matrix4())
  pictures(2)
  expect(strongest(group.position)).toBeCloseTo(FULL)
})

// A picture under 0.8 m is a head: its shadow map covers little, and so draws finer edges. From 2.7 m on it is a group, seen through a wider lens.
test.each([
  [0.79, 14, 0.4898], [0.8, 14, 1.2], [2.69, 14, 1.2], [2.7, 20, 2.2],
])('a picture of %d m is taken through a lens of %d degrees, from a little above', (height, degrees, covers) => {
  stage.look([0, 1.1, 0.2], height, 0)
  pictures(2)
  const { camera, scene } = stage, away = height / 2 / Math.tan((degrees / 2) * Math.PI / 180)
  expect(camera.fov).toBe(degrees)
  expect(camera.position.z - 0.2).toBeCloseTo(away, 6)
  expect(camera.position.y - 1.1).toBeCloseTo(0.07 * away, 6)
  const key = scene.children.find((one) => one instanceof THREE.DirectionalLight && one.castShadow) as THREE.DirectionalLight
  expect(key.shadow.camera.right).toBeCloseTo(covers, 6)
})

const shadow = () => {
  const key = stage.scene.children.find((one) => one instanceof THREE.DirectionalLight && one.castShadow) as THREE.DirectionalLight
  return [key.shadow.camera.right, key.shadow.normalBias, key.shadow.bias]
}
/** The lens and the shadow of a picture that is taken anew. */
const anew = async (height: number) => {
  const mine = stage
  stage = await createStage(canvas())
  stage.look([0, 1.1, 0], height, 0)
  const all = [stage.camera.fov, ...shadow()]
  stage.dispose()
  stage = mine
  return all
}

test.each([[0.4, 0.784], [0.784, 0.4], [0.56, 1.18], [1.18, 0.56]])('the shadow reaches as far in a picture that goes from %d to %d m as in one taken anew', async (from, to) => {
  stage.look([0, 1.1, 0], from, 0)
  const before = shadow()
  // its edges keep still until the camera does
  for (const share of [0.3, 0.7, 1]) {
    stage.follow([0, 1.1, 0], from + (to - from) * share, undefined, true)
    expect(shadow()).toEqual(before)
  }
  stage.follow([0, 1.1, 0], to)
  expect([stage.camera.fov, ...shadow()]).toEqual(await anew(to))
})

test.each([[1.3, 2.5], [2.5, 2.9], [2.9, 2.5]])('a picture of a whole person that goes from %d to %d m leaves the lens and the shadow as the page has them', (from, to) => {
  stage.look([0, 1.1, 0], from, 0)
  const key = stage.scene.children.find((one) => one instanceof THREE.DirectionalLight && one.castShadow) as THREE.DirectionalLight
  key.shadow.camera.right = 1.7
  const before = [stage.camera.fov, ...shadow()]
  stage.follow([0, 1.1, 0], to)
  expect([stage.camera.fov, ...shadow()]).toEqual(before)
})

/** Another stage on a page of this size, in place of the one that every test has. */
async function paged(clientWidth: number, clientHeight: number) {
  const page = Object.assign(canvas(), { clientWidth, clientHeight })
  stage.dispose()
  stage = await createStage(page)
  stage.look([0, 0.9, 0], 1.2, 0)
  return page
}
/** Where chin, hips and knees lie on the canvas, in pixels from its top. */
const rows = ({ camera, renderer } = stage) => {
  camera.updateMatrixWorld()
  return [1.4, 0.9, 0.5].map((y) => (1 - new THREE.Vector3(0, y, 0).project(camera).y) / 2 * renderer.domElement.clientHeight)
}
/** The same rows for somebody who has had this window and what covers it all along. */
async function always(width: number, height: number, below: number, above: number) {
  const mine = stage, page = Object.assign(canvas(), { clientWidth: width, clientHeight: height })
  stage = await createStage(page)
  stage.cover(below, above)
  stage.look([0, 0.9, 0], 1.2, 0)
  pictures(2)
  const all = rows()
  stage.dispose()
  stage = mine
  return all.map((y) => expect.closeTo(y, 3))
}

test('a page that takes another size is drawn in it at once, and sized once', async () => {
  const page = await paged(800, 600), { renderer } = stage, size = renderer.setSize
  let sizes = 0
  renderer.setSize = function (...of) { sizes++; return size.apply(this, of) }
  const seen = ([[800, 600], [800, 600], [390, 417], [390, 417], [0, 0], [390, 417]] as const).map(([clientWidth, clientHeight]) => {
    Object.assign(page, { clientWidth, clientHeight })
    pictures()
    return [...shows(page) ?? [], stage.camera.aspect]
  })
  const wide = [800, 600, 800 / 600], narrow = [390, 417, 390 / 417]
  expect(seen).toEqual([wide, wide, narrow, narrow, narrow, narrow])
  expect(sizes).toBe(1)
})

// the picture of the size before is stretched by a little for one sixtieth of a second
test.each<[string, (grow: () => void) => void]>([
  ['before every picture of the studio', (grow) => void stage.onFrame(grow)],
  ['in an animation frame after it', (grow) => { const go = () => { requestAnimationFrame(go); grow() }; go() }],
])('a page that changes its size %s never shows an empty canvas', async (_, when) => {
  const page = await paged(800, 600)
  let on = false
  pictures()
  when(() => { if (on) Object.assign(page, { clientWidth: page.clientWidth - 10 }) })
  pictures()
  on = true
  const seen = Array.from({ length: 6 }, () => (pictures(), shows(page)))
  on = false
  pictures()
  expect(seen).toEqual([800, 790, 780, 770, 760, 750].map((wide) => [wide, 600]))
  expect(shows(page)).toEqual([740, 600])
})

// the sheet of the viewer is 42 % of a low window, and the bar of a phone browser goes away
test('a panel that grows with the window leaves the picture on the canvas, and the person in the middle of what is free', async () => {
  const page = await paged(390, 560), panel = { clientWidth: 390, clientHeight: 235 }
  const told = new ResizeObserver(() => stage.cover(panel.clientHeight, 58))
  told.observe(panel as Element)
  pictures(2)
  const seen = Array.from({ length: 8 }, (_, i) => {
    const clientHeight = 570 + i * 10
    Object.assign(page, { clientHeight })
    panel.clientHeight = Math.round(0.42 * clientHeight)
    pictures()
    return shows(page)
  })
  expect(seen).toEqual(Array.from({ length: 8 }, (_, i) => [390, 570 + i * 10]))
  pictures()
  expect(rows()).toEqual(await always(390, 640, 269, 58))
  // and a panel that is opened by hand, in a window that stays
  panel.clientHeight = 120
  pictures()
  expect(shows(page)).toEqual([390, 640])
  pictures()
  expect(rows()).toEqual(await always(390, 640, 120, 58))
  told.disconnect()
})

test.each([[800, 600], [390, 417]])('what covers the page while nobody sees it is free of the person when the page is shown again at %i by %i', async (width, height) => {
  const page = await paged(800, 600)
  pictures(2)
  Object.assign(page, { clientWidth: 0, clientHeight: 0 })
  pictures()
  stage.cover(240, 40)
  pictures()
  Object.assign(page, { clientWidth: width, clientHeight: height })
  pictures()
  expect(shows(page)).toEqual([width, height])
  expect(rows()).toEqual(await always(width, height, 240, 40))
})

test('a page that has stopped the studio keeps its last picture when something covers it, and the next one it draws is right', async () => {
  const page = await paged(800, 600)
  pictures(2)
  stage.renderer.setAnimationLoop(null)
  stage.cover(240, 40)
  pictures(2)
  expect(shows(page)).toEqual([800, 600])
  stage.renderer.render(stage.scene, stage.camera)
  expect(rows()).toEqual(await always(800, 600, 240, 40))
  // nobody else would size the canvas now
  Object.assign(page, { clientWidth: 390, clientHeight: 417 })
  pictures()
  stage.renderer.render(stage.scene, stage.camera)
  expect(shows(page)).toEqual([390, 417])
  expect(rows()).toEqual(await always(390, 417, 240, 40))
})

test.each([3.8, 4.2])('ten people %d m from the middle, where the floor ends, leave the one in the middle their shades', (front) => {
  const middle = somebody()
  stage.scene.add(middle.group, ...Array.from({ length: 10 }, (_, i) => somebody((i - 4.5) * 0.35, front).group))
  stage.look([0, 0.9, 0], 4, 0)
  pictures(60)
  expect(strongest(middle.group.position)).toBeCloseTo(FULL)
})

test.each([1.7, 1.2])('one of twelve people who becomes somebody %d m tall does not lose their shades from one picture to the next', async (tall) => {
  const jumps: number[] = []
  let had = 0
  for (let who = 0; who < 12; who++) {
    stage.dispose()
    stage = await createStage(canvas())
    const { camera, controls, scene } = stage, from = (degrees: number) => {
      const turn = (degrees * Math.PI) / 180
      camera.position.set(Math.sin(turn) * 11, 8, Math.cos(turn) * 11)
      controls.update()
    }
    stage.look([0, 0.7, 0], 3.4, 0)
    // each in a group that stays when they change, as in `People`
    const places = Array.from({ length: 12 }, (_, i) => {
      const turn = ((i + 0.5) / 12) * 2 * Math.PI, place = new THREE.Group().add(somebody().group)
      place.position.set(1.75 * Math.sin(turn), 0, 1.75 * Math.cos(turn))
      return place
    })
    scene.add(...places)
    from(0)
    pictures(60)
    // far enough round that some of them keep their shades only because they had them
    from(20)
    pictures(60)
    let was = strongest(places[who].position)
    if (was > 0.8) had++
    places[who].clear().add(somebody(0, 0, tall).group)
    for (let i = 0; i < 30; i++) {
      pictures()
      const is = strongest(places[who].position)
      jumps.push(Math.abs(is - was))
      was = is
    }
  }
  expect(had).toBe(10)
  // a hand-over takes 0.3 s, which is 18 pictures
  expect(Math.max(...jumps)).toBeLessThan((1.1 * FULL) / 18)
})
