/** A street for a page that has a WebGLRenderer: two nets, two draw calls, whoever is in it. The people are read with `texelFetch` and `gl_InstanceID` out of the lists of src/crowd/lists.ts, and the drawing is all in this file. Driven by tools/crowd/webgl.ts. */
import * as THREE from 'three'
import { carried, readPerson, type Net } from '../../../src/crowd/format.ts'
import { CrowdLists, GLSL, openStreet, type Table } from '../../../src/crowd/lists.ts'
import { clipsOf, type Part, type Spot } from '../../../src/crowd/play.ts'
import { lines, played, street as lanes } from './plan.ts'
import { set } from './set.ts'

const asked = new URLSearchParams(location.search), get = (n: string, or: string) => asked.get(n) ?? or
const load = (name: string) => fetch(`/${get('folder', '')}/${name}`)
const street = openStreet(await (await load('street.bin')).arrayBuffer()), { file, nets, rows, paints } = street, WORDS = file.row / 4
const scene = get('scene', 'lines'), COUNT = +get('count', '24')

const renderer = new THREE.WebGLRenderer({ antialias: true }), gl = renderer.getContext() as WebGL2RenderingContext
// every call that draws, with how many are drawn by it: counted at the door of the chip and not by three.js
const drawn: { people: number; triangles: number }[] = []
for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements'] as const) {
  const real = (gl[name] as (...a: number[]) => void).bind(gl)
  ;(gl as unknown as Record<string, unknown>)[name] = (...a: number[]) => { drawn.push({ people: name === 'drawElementsInstanced' ? a[4] : 0, triangles: (a[1] / 3) * (name.endsWith('Instanced') ? a.at(-1)! : 1) }); real(...a) }
}
renderer.setPixelRatio(1)
const width = +get('width', '1120'), height = +get('height', '440')
renderer.setSize(width, height)
document.body.append(renderer.domElement)
renderer.shadowMap.enabled = asked.has('shadow')
renderer.toneMapping = THREE.ACESFilmicToneMapping
const { view, actors } = scene === 'street' ? lanes(street, COUNT, width / height) : lines(street, COUNT, height, +get('tall', '140'), +get('from', '0')), { world, camera } = set(THREE, scene, view, width / height)
// WebGPURenderer maps the tones of the sky too, and this one only those of what is drawn
world.add(new THREE.Mesh(new THREE.SphereGeometry(390, 16, 8), new THREE.MeshBasicMaterial({ color: world.background as THREE.Color, side: THREE.BackSide })))

const whole = (t: Table<Uint32Array>, two = false) => { const map = new THREE.DataTexture(t.data, t.width, t.height, two ? THREE.RGIntegerFormat : THREE.RedIntegerFormat, THREE.UnsignedIntType); map.internalFormat = two ? 'RG32UI' : 'R32UI'; map.needsUpdate = true; return map }
const real = (t: Table<Float32Array>) => { const map = new THREE.DataTexture(t.data, t.width, t.height, THREE.RGBAFormat, THREE.FloatType); map.needsUpdate = true; return map }
const lists = new CrowdLists(street, { most: COUNT, swap: +get('swap', '54') }), { bones, who } = lists, textures = { crowdRows: { value: whole(rows) }, crowdWho: { value: whole(who, true) }, crowdBones: { value: real(bones) }, crowdPaints: { value: real(paints) } }
const meshes = nets.map((net, line) => {
  const geometry = new THREE.InstancedBufferGeometry(), empty = new THREE.BufferAttribute(new Float32Array(net.carried.length * 3), 3), uniforms = { ...textures, crowdNet: { value: new THREE.Vector4(line, net.first, net.normals, WORDS) } }
  geometry.setIndex(new THREE.BufferAttribute(net.indices, 1))
  // three.js asks for a place, and shades flat what has no normals
  geometry.setAttribute('position', empty).setAttribute('normal', empty)
  geometry.setAttribute('crowdCarried', new THREE.BufferAttribute(net.carried, 1))
  const wears = <M extends THREE.Material>(material: M): M => {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${GLSL}\nvarying vec3 crowdColor;`).replace('#include <color_vertex>', '#include <color_vertex>\ncrowdColor = crowdPaint();')
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = crowdFacing();').replace('#include <begin_vertex>', 'vec3 transformed = crowdPoint();')
      // the way the surface faces is that of the person seen from close by, on both sides of a triangle
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 crowdColor;').replace('#include <color_fragment>', 'diffuseColor.rgb *= crowdColor;').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
    }
    return material
  }
  const mesh = new THREE.Mesh(geometry, wears(new THREE.MeshStandardMaterial({ roughness: 0.82, side: THREE.DoubleSide })))
  mesh.customDepthMaterial = wears(new THREE.MeshDepthMaterial())
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = true
  world.add(mesh)
  return { mesh, geometry }
})

const [x, y, z] = view.at, eye = { x, y, z, pixels: height / (2 * Math.tan((view.fov * Math.PI) / 360)) }
const { to } = played(lists, actors, (seconds) => lists.step(seconds, eye))
function pose(seconds: number) {
  to(seconds)
  meshes.forEach(({ mesh, geometry }, k) => { geometry.instanceCount = lists.counts[k]; mesh.visible = lists.counts[k] > 0 })
  textures.crowdBones.value.needsUpdate = textures.crowdWho.value.needsUpdate = true
}
function draw(seconds: number) {
  drawn.length = 0
  pose(seconds)
  renderer.render(world, camera)
  const crowd = drawn.filter((d) => d.people)
  return { calls: drawn.length, people: crowd.map((d) => d.people), triangles: crowd.reduce((s, d) => s + d.triangles, 0), ofPeople: crowd.length, shadow: renderer.shadowMap.enabled }
}

/** The same shader in a context of its own and without three.js: where the chip puts every point of everybody at ten moments, read back and held against src/crowd/format.ts and check.json. */
async function check() {
  const { points, times, people } = (await (await load('check.json')).json()) as { points: number[]; times: number[]; people: { parts: [string, number][]; spot: Spot; places: number[][][] }[] }
  const g = document.createElement('canvas').getContext('webgl2')!, N = file.people.length, table = street.bones(N), order = street.who(N), read = file.people.map((_, i) => readPerson(file, rows.data.buffer as ArrayBuffer, i)), program = g.createProgram()!
  const shader = (type: number, source: string) => { const s = g.createShader(type)!; g.shaderSource(s, source); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s)!); g.attachShader(program, s) }
  shader(g.VERTEX_SHADER, `#version 300 es\n${GLSL}\nout vec3 place, facing;\nvoid main() { place = crowdPoint(); facing = crowdFacing(); gl_Position = vec4(crowdPaint(), 1.0); }`)
  shader(g.FRAGMENT_SHADER, '#version 300 es\nvoid main() {}')
  g.transformFeedbackVaryings(program, ['place', 'facing'], g.INTERLEAVED_ATTRIBS)
  g.linkProgram(program)
  if (!g.getProgramParameter(program, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(program)!)
  g.useProgram(program)
  const fill = (unit: number, name: string, t: Table<Uint32Array | Float32Array>, inside: number, format: number, type: number) => {
    g.activeTexture(g.TEXTURE0 + unit); g.bindTexture(g.TEXTURE_2D, g.createTexture())
    g.texImage2D(g.TEXTURE_2D, 0, inside, t.width, t.height, 0, format, type, t.data)
    for (const side of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_2D, side, g.NEAREST)
    g.uniform1i(g.getUniformLocation(program, name), unit)
    return () => { g.activeTexture(g.TEXTURE0 + unit); g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, t.width, t.height, format, type, t.data) }
  }
  // the last one is drawn first, so that nobody is where they stand in the list
  nets.forEach((_, k) => { for (let i = 0; i < N; i++) order.data.set([i, N - 1 - i], (k * N + i) * 2) })
  fill(0, 'crowdRows', rows, g.R32UI, g.RED_INTEGER, g.UNSIGNED_INT); fill(1, 'crowdWho', order, g.RG32UI, g.RG_INTEGER, g.UNSIGNED_INT); fill(2, 'crowdPaints', paints, g.RGBA32F, g.RGBA, g.FLOAT)
  const again = fill(3, 'crowdBones', table, g.RGBA32F, g.RGBA, g.FLOAT), size = table.width * 4, seen = { points: 0, metres: 0, degrees: 0, five: 0, fiveMetres: 0, error: 0 }
  const players = people.map(({ parts, spot }, i) => { const by = clipsOf(file, i); return street.player(i, parts.map(([n, turns]): Part => ({ clip: by.get(n)!, turns })), spot) })
  g.enable(g.RASTERIZER_DISCARD)
  for (const [k, net] of nets.entries()) {
    const n = net.carried.length, buffer = g.createBuffer(), out = g.createBuffer(), got = new Float32Array(n * N * 6), at = g.getAttribLocation(program, 'crowdCarried')
    const shares: Net = { indices: net.indices, zone: new Uint8Array(n), bone: Uint8Array.from({ length: n * 2 }, (_, i) => (net.carried[i >> 1] >> ((i % 2) * 8)) & 255), share: Uint8Array.from({ length: n * 2 }, (_, i) => { const s = (net.carried[i >> 1] >> 16) & 255; return i % 2 ? 255 - s : s }) }
    g.bindBuffer(g.ARRAY_BUFFER, buffer); g.bufferData(g.ARRAY_BUFFER, net.carried, g.STATIC_DRAW); g.enableVertexAttribArray(at); g.vertexAttribIPointer(at, 1, g.UNSIGNED_INT, 0, 0)
    g.bindBufferBase(g.TRANSFORM_FEEDBACK_BUFFER, 0, out); g.bufferData(g.TRANSFORM_FEEDBACK_BUFFER, got.byteLength, g.STREAM_READ)
    g.uniform4i(g.getUniformLocation(program, 'crowdNet'), k, net.first, net.normals, WORDS)
    for (const [t, when] of times.entries()) {
      for (let i = 0; i < N; i++) players[N - 1 - i].write(when, table.data, i * size)
      again()
      g.beginTransformFeedback(g.POINTS); g.drawArraysInstanced(g.POINTS, 0, n, N); g.endTransformFeedback()
      g.getBufferSubData(g.TRANSFORM_FEEDBACK_BUFFER, 0, got)
      for (let i = 0; i < N; i++) {
        const person = N - 1 - i, own = read[person].points[k], m = table.data.subarray(i * size, (i + 1) * size), places = carried(shares, 2, own.positions, m), ways = carried(shares, 2, own.normals, m, true)
        for (let v = 0; v < n; v++) {
          const o = (i * n + v) * 6, w = ways.subarray(v * 3, v * 3 + 3), long = Math.hypot(...w) || 1
          seen.points++
          seen.metres = Math.max(seen.metres, Math.hypot(got[o] - places[v * 3], got[o + 1] - places[v * 3 + 1], got[o + 2] - places[v * 3 + 2]))
          seen.degrees = Math.max(seen.degrees, (2 * Math.asin(Math.min(1, Math.hypot(got[o + 3] - w[0] / long, got[o + 4] - w[1] / long, got[o + 5] - w[2] / long) / 2)) * 180) / Math.PI)
        }
        if (k === 0) points.forEach((v, p) => { const o = (i * n + v) * 6; seen.five++; seen.fiveMetres = Math.max(seen.fiveMetres, Math.hypot(...people[person].places[t][p].map((c, r) => c - got[o + r]))) })
      }
    }
  }
  seen.error = g.getError()
  return { ...seen, chip: String(g.getParameter((g.getExtension('WEBGL_debug_renderer_info') ?? { UNMASKED_RENDERER_WEBGL: g.RENDERER }).UNMASKED_RENDERER_WEBGL)) }
}
/** From one frame to the next, as fast as the screen asks for them, and the processor's share of it for the movement, ms. */
async function time(frames: number) {
  const between: number[] = [], move: number[] = [], of = (a: number[]) => { const s = [...a].sort((x, y) => x - y), pick = (q: number) => +s[Math.min(s.length - 1, Math.floor(s.length * q))].toFixed(2); return { half: pick(0.5), most95: pick(0.95) } }
  let last = 0
  for (let i = 0; i < frames + 30; i++) {
    const now = await new Promise<number>(requestAnimationFrame), begun = performance.now()
    pose((i / 60) % 10)
    const took = performance.now() - begun
    renderer.render(world, camera)
    if (i > 30) { between.push(now - last); move.push(took) }
    last = now
  }
  return { count: COUNT, ...draw(0), between: of(between), move: of(move) }
}
/** The same place with nobody in it: what a picture of people is told from. */
function empty() {
  for (const { mesh } of meshes) mesh.visible = false
  renderer.render(world, camera)
}
const stage = { ready: true, draw, empty, check, time }
export type WebglStage = typeof stage
Object.assign(window, { stage })
// opened by hand, on a phone or in Safari
if (asked.has('play')) { const on = (now: number) => { draw((now / 1000) % 20); requestAnimationFrame(on) }; requestAnimationFrame(on) }
