# Luz e sombra

Você pode usar o estúdio da biblioteca ou o seu próprio renderer e as suas luzes.

## O estúdio

```ts
import { createStudio } from 'humanbuilder3d/three'

const studio = await createStudio(document.querySelector('canvas')!)
studio.look([0, 0.9, 0], 2.8, 30)
```

`createStudio` cria a luz sob a qual pele, cabelo e roupas foram feitos, um chão e uma câmera que o visitante pode girar.
A luz acompanha a câmera quando ela dá a volta, então o rosto continua iluminado.

`look` mostra um lugar, aqui com 2,8 m do mundo de cima a baixo, visto de 30 graus à direita, onde fica +X.
Sem esse valor, são 20 graus.
Depois que o visitante mexe na câmera, `look` mantém o ângulo dele e ignora os graus.
O chão some aos poucos, de 2 m a 4 m do meio da cena.
A sombra cobre cerca de 2,4 m, ou 4,4 m quando você mostra 2,7 m ou mais, e menos quando você mostra só um rosto.
Dez pessoas ao mesmo tempo têm sombra neste chão: as dez que aparecem maiores na imagem.
Use o estúdio para uma pessoa ou para algumas que ficam próximas.

`studio.scene` é uma cena comum, e você pode adicionar coisas a ela.
O tone mapping dela também vale para os seus objetos.

## Sua própria luz

Este é um `main.ts` completo para uma página com um canvas.
O exemplo [examples/own-lights](../../../examples/own-lights) tem a mesma luz, uma câmera que gira e uma imagem que acompanha o tamanho da janela.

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

O renderer precisa ser um `WebGPURenderer`, que também roda em WebGL 2.
As pessoas já projetam e recebem sombras. A luz, o chão e o renderer precisam dos ajustes acima.

## Uma sombra que serve para pessoas

Os padrões do three.js são grosseiros demais para um rosto.
Dois ajustes importam:

- `mapSize` é o número de pixels da sombra. O padrão é 512 e, nesse tamanho, a sombra do queixo no pescoço sai curta demais. O exemplo usa 2048.
- `shadow.camera` é a área em que esses pixels se espalham. Deixe essa área tão pequena quanto o lugar onde as pessoas andam. Aqui ela tem 5 m de largura, então um pixel cobre cerca de 2,4 mm. Quem está fora dela não tem sombra.

A luz não precisa de `bias` nem de `normalBias` para as pessoas: a pele, o cabelo e as roupas já leem a sombra um pouco afastada da superfície.

## O brilho nos olhos

Os olhos refletem a luz direta mais forte que chega até eles, com a direção e a cor dela.
Valem as luzes direcional, pontual, spot e de área, e não há nada para configurar.
Onde nenhuma luz dessas chega, eles só refletem `scene.environment`, de leve.

Uma parede só esconde a luz dos olhos quando as duas têm `castShadow`, como em qualquer outra sombra.

Quando as pessoas andam para longe, mantenha os ajustes de sombra acima e leve a luz junto:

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

A luz precisa manter a mesma distância e a mesma direção até o alvo, senão as sombras giram enquanto ela anda.

## A luz do estúdio na sua cena

`lamps` e `room` são as duas partes da luz do estúdio, sem o chão, a câmera e o tone mapping dele.
As duas vêm de `humanbuilder3d/three`.
Use as duas quando você tem o seu próprio renderer e quer que as pessoas fiquem parecidas com o que são no estúdio.

```ts
const light = lamps(scene), around = room(renderer)
scene.environment = around.texture
light.hold('group')
light.aim(new THREE.Vector3(0, 0.9, 0))
```

`hold` diz quanto a sombra cobre: 0,44 m com `'head'`, 2,4 m com `'person'` e 4,4 m com `'group'`.
`aim` aponta as duas lâmpadas para um lugar.
Chame de novo quando as pessoas tiverem andado para longe dali.
No fim, chame `light.dispose()` e `around.dispose()`.

## Tone mapping

Sem tone mapping, tudo o que é mais claro que o branco é cortado, e a pele iluminada vira manchas chapadas.
Defina `renderer.toneMapping`, como acima, e escolha a curva olhando para rostos, tanto claros quanto escuros.
O estúdio usa uma curva própria, então a mesma pessoa fica um pouco diferente nele e sob as suas luzes.

Se as pessoas parecem escuras ou claras demais, mude a luz ou `renderer.toneMappingExposure`.
Todas recebem a mesma luz, então confira com mais de um tom de pele.
