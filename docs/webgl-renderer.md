# If your project uses WebGLRenderer

humanbuilder3d needs `WebGPURenderer`, and says so when it gets another one.
The skin, hair and clothes are written in the shading language of three.js, TSL, which `WebGLRenderer` cannot read.

The name misleads: `WebGPURenderer` does not need WebGPU.
Where the browser does not have it, it draws with WebGL 2, the same as `WebGLRenderer`.

## Change the renderer

Import three.js from `three/webgpu`, and wait for the renderer before the first picture:

```ts
import * as THREE from 'three/webgpu'

const renderer = new THREE.WebGPURenderer({ antialias: true })
await renderer.init()
document.body.append(renderer.domElement)
```

To see what a visitor without WebGPU sees, add `forceWebGL: true` to those options.

`three/webgpu` has everything that `three` has, except `WebGLRenderer` and what belongs to it.

## What to look for in your own code

- Built-in materials such as `MeshStandardMaterial` work as they are.
- `ShaderMaterial`, `RawShaderMaterial` and `onBeforeCompile` do not work. Such a material has to be written again with TSL.
- `EffectComposer` and its passes do not work. `RenderPipeline` takes their place.

The [guide to WebGPURenderer](https://threejs.org/manual/#en/webgpurenderer) of three.js explains each of these.

## If you cannot change it

Then this version is not for your project yet, except for people far away.
`humanbuilder3d/crowd/lists` gives a crowd as lists that a WebGL 2 page makes textures of, with the part of the shader that reads them: see [Drawing it](crowd.md#drawing-it).

A person as a GLB file, which any renderer can show, was tried and works, but it is not part of the library.
