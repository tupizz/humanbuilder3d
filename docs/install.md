# Install

humanbuilder3d is a package for the browser, written in TypeScript, and its types come with it.
It needs three.js 0.187 or 0.188.

The package comes to npm with version 0.1.0.
Until then, build it with [Node.js](https://nodejs.org) 22.18 or later. In the folder of your project:

```sh
git clone --depth 1 https://github.com/tupizz/humanbuilder3d ../humanbuilder3d
npm ci --prefix ../humanbuilder3d
npm run library --prefix ../humanbuilder3d
npm config set install-links=true --location=project
npm install three@0.188 ../humanbuilder3d/dist-lib
```

The repository goes into a folder beside your project.
Keep the line with `install-links`: it makes npm copy the package, and a link would bring a second three.js.
Installing the repository itself, with `github:tupizz/humanbuilder3d`, does not work: it holds the sources, and the package is built from them.

With TypeScript, also run `npm install -D @types/three@0.188`.

[Start in five minutes](guide/start.md) goes from an empty folder to a person who walks.

[Export a character](export.md) shows how to save a GLB and use the bone maps in Blender, Godot, Unity and Unreal.

## Vite

There is nothing to configure in development.
For the build, tell Vite that your visitors have browsers from 2022 or later, because the code below waits at the top of the file:

```js
// vite.config.js
export default { build: { target: 'es2022' } }
```

Put a canvas in the page and give it a height:

```html
<style>
  body { margin: 0; }
  canvas { display: block; width: 100%; height: 100vh; }
</style>
<canvas></canvas>
<script type="module" src="/main.ts"></script>
```

```ts
// main.ts
import { createStudio, People } from 'humanbuilder3d/three'

const studio = await createStudio(document.querySelector('canvas')!)
const people = await People.create({ renderer: studio.renderer, camera: studio.camera })
studio.scene.add(people.object)
studio.onFrame((ms) => people.update(ms))

const ana = await people.add({ seed: 7, sex: 'female', height: 1.68, weight: 64 })
```

The whole project is in [examples/vite](../examples/vite).

## Your own scene

`createStudio` is for pages that have no scene yet.
If you have one, give your renderer and camera to `People.create`, and call `people.update` before you render:

```ts
const people = await People.create({ renderer, camera })
scene.add(people.object)

renderer.setAnimationLoop((ms) => {
  people.update(ms)
  renderer.render(scene, camera)
})
```

The renderer must be a `WebGPURenderer`. It also runs in browsers that only have WebGL 2.
If yours is a `WebGLRenderer`, read [webgl-renderer.md](webgl-renderer.md).

Lights and shadows for people are in [examples/own-lights](../examples/own-lights), and [Light and shadow](guide/light.md) explains them.

## React Three Fiber

Give the `Canvas` a `WebGPURenderer`, and move the people in `useFrame`:

```tsx
import { Canvas } from '@react-three/fiber'
import { WebGPURenderer } from 'three/webgpu'

export const Scene = () => (
  <Canvas
    gl={async (props) => {
      const renderer = new WebGPURenderer(props as ConstructorParameters<typeof WebGPURenderer>[0])
      await renderer.init()
      return renderer
    }}
  />
)
```

[examples/react-three-fiber](../examples/react-three-fiber) has a `Crowd` component that adds people, moves them and frees them again.
It was tried with version 9.8, also in `StrictMode`.

## Next.js

Make the scene in a client component, inside `useEffect`, and call `dispose` when it goes.
[examples/next](../examples/next) does this.
It was tried with version 16.5, in development and built.

## One HTML file

Without a build tool the browser has to know where the packages are, and an import map tells it.
The one in [examples/html](../examples/html) points at `node_modules`.
On a server of your own, copy the two packages to it and change the addresses.

## Where it was tried

All of this ran in Chrome on a Mac, with WebGPU, and the Vite project also with WebGL 2.
No phone has been measured yet.
