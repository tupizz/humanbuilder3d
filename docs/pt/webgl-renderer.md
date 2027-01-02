# Se o seu projeto usa WebGLRenderer

O humanbuilder3d precisa do `WebGPURenderer`, e avisa quando recebe outro.
A pele, o cabelo e as roupas são escritos na linguagem de shading do three.js, a TSL, que o `WebGLRenderer` não lê.

O nome engana: o `WebGPURenderer` não precisa de WebGPU.
Onde o navegador não tem WebGPU, ele desenha com WebGL 2, assim como o `WebGLRenderer`.

## Trocar o renderer

Importe o three.js de `three/webgpu` e espere pelo renderer antes do primeiro quadro:

```ts
import * as THREE from 'three/webgpu'

const renderer = new THREE.WebGPURenderer({ antialias: true })
await renderer.init()
document.body.append(renderer.domElement)
```

Para ver o que um visitante sem WebGPU vê, acrescente `forceWebGL: true` a essas opções.

`three/webgpu` tem tudo o que `three` tem, menos o `WebGLRenderer` e o que faz parte dele.

## O que procurar no seu código

- Materiais prontos, como `MeshStandardMaterial`, funcionam como estão.
- `ShaderMaterial`, `RawShaderMaterial` e `onBeforeCompile` não funcionam. Um material desses precisa ser reescrito com TSL.
- `EffectComposer` e os seus passes não funcionam. `RenderPipeline` toma o lugar deles.

O [guia do WebGPURenderer](https://threejs.org/manual/#en/webgpurenderer) do three.js, em inglês, explica cada um desses pontos.

## Se você não pode trocar

Então esta versão ainda não é para o seu projeto, a não ser para pessoas distantes.
`humanbuilder3d/crowd/lists` entrega uma multidão em listas que uma página WebGL 2 transforma em texturas, com a parte do shader que as lê: veja [Drawing it](../crowd.md#drawing-it), em inglês.

Você também pode [exportar uma pessoa como arquivo GLB](../export.md) para qualquer renderer compatível com glTF (página em inglês).
