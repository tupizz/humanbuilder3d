# Vida e olhar

Chame `people.update` a cada quadro, e as pessoas vivem sem que ninguém diga nada a elas:

```ts
renderer.setAnimationLoop((ms) => {
  people.update(ms)
  renderer.render(scene, camera)
})
```

Elas respiram de 12 a 16 vezes por minuto, piscam, passam o peso de uma perna para a outra e olham em volta.
A seed dá a cada pessoa um ritmo próprio.
Duas pessoas com a mesma seed têm o mesmo ritmo, então dê uma seed a cada uma.

Logo depois que elas aparecem, as pálpebras ficam abertas: o worker calcula como elas se fecham quando todos que estavam na fila já foram criados.
Quem foi criado antes, com [`prepare`](many.md), pisca desde o começo.

Elas não gesticulam sozinhas: peça [um aceno, um gesto de apontar ou uma conversa](movement.md#acenar-apontar-e-conversar) com `do`.
Não há fala: nem som, nem lábios que acompanhem um som.

## Mostrar o que sente

```ts
ana.feel('laugh', 0.8)
```

São oito: `calm` (tranquilo), `smile` (sorriso leve), `grin` (sorriso aberto), `laugh` (riso), `attention` (atenção), `doubt` (dúvida), `worry` (preocupação) e `tired` (cansaço).
O número diz a força, de 0 a 1.
O rosto passa de uma para outra sozinho: a sobrancelha e o olho começam, a boca vem depois, e os dois lados não chegam juntos.
`null` devolve o rosto ao repouso:

```ts
ana.feel(null)
```

Na primeira vez em que ela está perto, a boca é ajustada fora da página, o que leva cerca de um segundo.
Abaixo de 560 pixels da tela, da cabeça aos pés, a pessoa descansa o rosto, e acima de 620 ela retoma a expressão.
O que a imagem corta também conta, então um retrato está sempre perto o bastante.
Numa tela com dois pixels para cada pixel do CSS, isso dá 280 e 310 pixels do CSS.
Se o sorriso não aparece, aproxime a câmera: `studio.look([0, 1.15, 0], 1.3)` mostra a pessoa da cintura para cima.

## A câmera

Passe a câmera para `People.create`, e as pessoas olham para ela como olhariam para alguém que as observa:

```ts
const people = await People.create({ renderer, camera })
```

Elas olham para a câmera por alguns segundos, depois para outro lugar por um momento, e voltam.
Isso só acontece enquanto a câmera está mais ou menos na frente da cabeça, a até 40 graus para cada lado.
Deixe a câmera de fora se ninguém deve notar o visitante.

## Olhar para alguma coisa

```ts
const ball = new THREE.Mesh(new THREE.SphereGeometry(0.1), new THREE.MeshStandardNodeMaterial({ color: '#7a2e2e' }))
ball.position.set(1, 1.2, 1.5)
scene.add(ball)

ana.look(ball)
```

Os olhos e a cabeça seguem a bola, também enquanto ela se move e enquanto Ana anda.
Um alvo pode ser um lugar, um objeto do three.js ou qualquer coisa com um `at`.

Três coisas para saber:

- Só os olhos e a cabeça viram. Para algo atrás dela, use também `turn`.
- Ninguém encara para sempre. Quando o alvo está parado, de vez em quando ela desvia o olhar por cerca de um segundo e volta.
- Um alvo vale até você dar outro.

Devolva o olhar a ela com `null`:

```ts
ana.look(null)
```

## Olhar para alguém

O `at` de uma pessoa fica no chão, entre os pés, então `ana.look(leo)` faz Ana olhar para os pés dele.
Em vez disso, dê a altura dos olhos:

```ts
const leo = await people.add({ seed: 12, sex: 'male', height: 1.82 }, { at: [1, 0, 1] })
ana.look({ get at(): Vec3 { return [leo.at[0], leo.person.height - 0.12, leo.at[2]] } })
```

O TypeScript precisa do tipo aqui: `import type { Vec3 } from 'humanbuilder3d/three'`.
Os 0,12 m do topo da cabeça até os olhos são uma estimativa, suficiente para este caso.

## `update` ou `step`

`people.update(ms)` recebe o relógio da página e calcula quanto tempo passou.
Ele nunca avança as pessoas mais do que cerca de um doze avos de segundo de uma vez.
Depois de uma pausa, elas continuam de onde estavam e, em uma página que desenha menos de 12 quadros por segundo, elas se movem mais devagar do que o relógio.

`people.step(seconds)` recebe o tempo que você quer que passe.
Use quando o seu jogo tem um relógio próprio, ou para câmera lenta:

```ts
let last = performance.now()
renderer.setAnimationLoop((ms) => {
  people.step(Math.min((ms - last) / 1000, 0.1) * 0.5)
  last = ms
  renderer.render(scene, camera)
})
```

`step` processa todo o tempo que você der, então limite esse valor você mesmo, como `Math.min` faz aqui.
Use um dos dois, nunca ambos.

## Pausar

Para pausar, pare de chamar `update` e continue renderizando:

```ts
let paused = false
addEventListener('keydown', (event) => { if (event.key === 'p') paused = !paused })

renderer.setAnimationLoop((ms) => {
  if (!paused) people.update(ms)
  renderer.render(scene, camera)
})
```

Todo mundo fica parado, e um `done` que você espera não resolve até que as pessoas continuem.
O mesmo acontece em uma aba escondida, onde o navegador para de pedir quadros.
