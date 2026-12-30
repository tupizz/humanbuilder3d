# Light and shadow

You can use the studio of the library, or your own renderer and lights.

## The studio

```ts
import { createStudio } from 'humanbuilder3d/three'

const studio = await createStudio(document.querySelector('canvas')!)
studio.look([0, 0.9, 0], 2.8, 30)
```

`createStudio` makes the light that skin, hair and clothes were made under, a floor, and a camera that the visitor can turn.
The light comes along when the camera goes round, so the face stays lit.

`look` shows a place, here with 2.8 m of the world from top to bottom, seen from 30 degrees to the right, where +X is.
Left out, it is 20 degrees.
Once the visitor has touched the camera, `look` keeps their angle and ignores the degrees.
The floor fades out from 2 m to 4 m around the middle of the scene.
The shadow covers about 2.4 m, or 4.4 m when you show 2.7 m or more, and less when you show only a face.
Ten people at once have a shadow on this floor: the ten who are largest in the picture.
Use the studio for one person or a few who stand close together.

`studio.scene` is an ordinary scene, and you can add to it.
Its tone mapping also applies to your objects.

## Your own light

This is a complete `main.ts` for a page with a canvas.
[examples/own-lights](../../examples/own-lights) has the same light, a camera to turn, and a picture that follows the size of the window.

```ts
import { People } from 'humanbuilder3d/three'
import * as THREE from 'three/webgpu'

const renderer = new THREE.WebGPURenderer({ canvas: document.querySelector('canvas')!, antialias: true })
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.setSize(innerWidth, innerHeight)
await renderer.init()

const scene = new THREE.Scene()
scene.background = new THREE.Color('#d9d6d0')
const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 50)
camera.position.set(0, 1.4, 5)
camera.lookAt(0, 0.9, 0)

const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: '#c9c4bb', roughness: 1 }))
floor.receiveShadow = true

const sun = new THREE.DirectionalLight('#fff', 3)
sun.position.set(2, 4, 3)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 1, far: 10 })
scene.add(floor, sun, new THREE.HemisphereLight('#fff', '#8a8178', 1.5))

const people = await People.create({ renderer, camera })
scene.add(people.object)
renderer.setAnimationLoop((ms) => {
  people.update(ms)
  renderer.render(scene, camera)
})
await people.add({ seed: 7 })
```

The renderer must be a `WebGPURenderer`, which also runs on WebGL 2.
People cast and receive shadows by themselves. The light, the floor and the renderer need the settings above.

## A shadow that suits people

The defaults of three.js are too coarse for a face.
Two settings matter:

- `mapSize` is the number of pixels in the shadow. The default is 512, and at that size the shadow of the chin on the neck comes out too short. The example uses 2048.
- `shadow.camera` is the area those pixels are spread over. Keep it as small as the place where people walk. Here it is 5 m wide, so one pixel covers about 2.4 mm. People outside of it have no shadow.

The light needs no `bias` or `normalBias` for people: their skin, hair and clothes read the shadow a little off their surface by themselves.

## The glint in the eyes

Eyes mirror the strongest direct light that reaches them, with its direction and its color.
A directional, point, spot or area light counts, and there is nothing to set.
Where no such light reaches them, they only mirror `scene.environment`, faintly.

A wall hides the light from the eyes only when both have `castShadow`, as with any other shadow.

When people walk far, keep the shadow settings from above and move the light along:

```ts
const sun = new THREE.DirectionalLight('#fff', 3)
scene.add(sun, sun.target)

renderer.setAnimationLoop((ms) => {
  people.update(ms)
  const [x, , z] = ana.at
  sun.target.position.set(x, 0, z)
  sun.position.set(x + 2, 4, z + 3)
  renderer.render(scene, camera)
})
```

The light must keep the same distance and direction to its target, or the shadows turn as she walks.

## The light of the studio in your own scene

`lamps` and `room` are the two parts of the light of the studio, without its floor, camera and tone mapping.
Both come from `humanbuilder3d/three`.
Use them when you have a renderer of your own and want people to look close to how they do in the studio.

```ts
const light = lamps(scene), around = room(renderer)
scene.environment = around.texture
light.hold('group')
light.aim(new THREE.Vector3(0, 0.9, 0))
```

`hold` says how much the shadow covers: 0.44 m for `'head'`, 2.4 m for `'person'` and 4.4 m for `'group'`.
`aim` points both lamps at a place.
Call it again when the people have walked away from there.
At the end, call `light.dispose()` and `around.dispose()`.

## Tone mapping

Without tone mapping, everything brighter than white is cut off, and lit skin turns into flat patches.
Set `renderer.toneMapping`, as above, and choose the curve by looking at faces, both light and dark ones.
The studio uses a curve of its own, so the same person looks a little different there than under your lights.

If people look too dark or too bright, change the light or `renderer.toneMappingExposure`.
Every person gets the same light, so check with more than one skin tone.
