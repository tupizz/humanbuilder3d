# Quando algo dá errado

## Nada aparece

Olhe primeiro o console.
Se ele diz que o canvas tem 0 pixel de altura, dê uma altura a ele no CSS:

```css
canvas { display: block; width: 100%; height: 100vh; }
```

Se ele não diz nada, confira estes pontos:

- `people.object` está na sua cena: `scene.add(people.object)`.
- `people.update(ms)` roda antes de cada quadro.
- A câmera aponta para as pessoas. Elas ficam em pé no chão, em `y = 0`, e uma unidade é um metro.

## `humanbuilder3d needs WebGPURenderer`

O seu renderer é um `WebGLRenderer`. A página [Se o seu projeto usa WebGLRenderer](webgl-renderer.md) mostra como trocar.

## `The worker of humanbuilder3d did not start`, ou um arquivo `.bin` `could not be fetched`

O seu bundler ou servidor não levou junto os arquivos da biblioteca.
Copie os arquivos para a sua pasta pública e passe `base`, como mostra [Servir os arquivos de outro endereço](serving-files.md).
Se você já tinha copiado e parou de funcionar depois de uma atualização, a pasta é da versão anterior: copie `dist/data` de novo, e também `dist/worker.js` se o seu site o serve.

## A sombra embaixo do queixo sai curta ou com a borda serrilhada

O three.js começa com uma sombra grosseira sobre uma área grande, grosseira demais para um rosto.
Deixe a sombra mais fina e desenhe só onde as pessoas estão:

```ts
const sun = new THREE.DirectionalLight('#fff', 3)
sun.position.set(2, 4, 3)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 1, far: 10 })
scene.add(sun)
```

[Luz e sombra](../guide/pt/light.md) explica o que cada ajuste faz.

## `height is 168, outside 1.4 to 1.92`

As alturas são em metros. O erro diz a faixa desta pessoa, e [parameters.md](../parameters.md), em inglês, lista todas.

## `Give two of weight, fat and muscle, not all three`

O terceiro valor vem dos outros dois.

## Várias pessoas demoram para aparecer

Elas são criadas uma depois da outra, em um worker, para que a página continue livre.
Mostre cada uma assim que ficar pronta:

```ts
for (const seed of [1, 2, 3]) people.add({ seed }, { at: [seed - 2, 0, -1] }).catch(console.error)
```

[Várias pessoas e distância](../guide/pt/many.md) fala mais sobre isso.

## A memória não para de crescer

Tirar `human.object` da cena não libera a memória. Use `people.remove(human)`, e `people.dispose()` quando a cena acabar.

## A mesma pessoa muda de aparência depois de uma atualização

As mesmas opções dão a mesma pessoa dentro de uma versão.
Uma versão nova pode desenhar essa pessoa de outro jeito.
Um [personagem](../character.md) salvo continua a mesma pessoa.
