# Instalação

O humanbuilder3d é um pacote para o navegador, escrito em TypeScript, e já vem com os tipos.
Ele precisa do three.js 0.187 ou 0.188.

O pacote chega ao npm com a versão 0.1.0.
Até lá, monte o pacote com o [Node.js](https://nodejs.org) 22.18 ou mais novo. Na pasta do seu projeto:

```sh
git clone --depth 1 https://github.com/tupizz/humanbuilder3d ../humanbuilder3d
npm ci --prefix ../humanbuilder3d
npm run library --prefix ../humanbuilder3d
npm config set install-links=true --location=project
npm install three@0.188 ../humanbuilder3d/dist-lib
```

O repositório vai para uma pasta ao lado do seu projeto.
Mantenha a linha com `install-links`: com ela o npm copia o pacote, e um atalho traria um segundo three.js.
Instalar o próprio repositório, com `github:tupizz/humanbuilder3d`, não funciona: lá fica o código-fonte, e o pacote é gerado a partir dele.

Se você usa TypeScript, rode também `npm install -D @types/three@0.188`.

O guia [Comece em cinco minutos](../guide/pt/start.md) vai de uma pasta vazia até uma pessoa que anda.

A página [Export a character](../export.md), em inglês, mostra como salvar um GLB e usar as listas de ossos no Blender, no Godot, no Unity e no Unreal.

## Vite

Em desenvolvimento, não há nada para configurar.
Para o build, diga ao Vite que seus visitantes usam navegadores de 2022 em diante, porque o código abaixo usa `await` no topo do arquivo:

```js
// vite.config.js
export default { build: { target: 'es2022' } }
```

Coloque um canvas na página e dê uma altura a ele:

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

O projeto completo está em [examples/vite](../../examples/vite).

## Sua própria cena

O `createStudio` serve para páginas que ainda não têm uma cena.
Se você já tem a sua, passe o renderer e a câmera para `People.create` e chame `people.update` antes de renderizar:

```ts
const people = await People.create({ renderer, camera })
scene.add(people.object)

renderer.setAnimationLoop((ms) => {
  people.update(ms)
  renderer.render(scene, camera)
})
```

O renderer precisa ser um `WebGPURenderer`, que também roda em navegadores que só têm WebGL 2.
Se o seu é um `WebGLRenderer`, leia [Se o seu projeto usa WebGLRenderer](webgl-renderer.md).

O exemplo [examples/own-lights](../../examples/own-lights) mostra luzes e sombras para pessoas, e [Luz e sombra](../guide/pt/light.md) explica cada ajuste.

## React Three Fiber

Passe um `WebGPURenderer` para o `Canvas` e movimente as pessoas no `useFrame`:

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

O exemplo [examples/react-three-fiber](../../examples/react-three-fiber) tem um componente `Crowd` que adiciona pessoas, movimenta todas elas e depois libera a memória.
Ele foi testado com a versão 9.8, também em `StrictMode`.

## Next.js

Crie a cena em um client component, dentro do `useEffect`, e chame `dispose` quando o componente sair da tela.
É o que faz o [examples/next](../../examples/next).
Ele foi testado com a versão 16.5, em desenvolvimento e depois do build.

## Um único arquivo HTML

Sem uma ferramenta de build, o navegador precisa saber onde estão os pacotes, e quem diz isso é um import map.
O de [examples/html](../../examples/html) aponta para `node_modules`.
No seu servidor, copie os dois pacotes para lá e troque os endereços.

## Onde foi testado

Tudo isso rodou no Chrome em um Mac, com WebGPU, e o projeto com Vite também com WebGL 2.
Ainda não medimos nada em celular.
