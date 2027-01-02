# Várias pessoas e distância

Adicione várias pessoas com uma chamada para cada uma:

```ts
const seeds = [1, 2, 3]
for (const [i, seed] of seeds.entries()) {
  people.add({ seed }, { id: `guest-${seed}`, at: [i - 1, 0, -1] }).catch(console.error)
}
```

Elas são criadas uma depois da outra, e este código mostra cada uma assim que fica pronta.
Com `await Promise.all(...)`, você espera até que todas estejam lá.

Dê a cada uma uma `seed` diferente.
Duas pessoas com as mesmas opções têm a mesma aparência e também respiram e piscam no mesmo ritmo.

## Encontrar alguém

`people.humans` é um `Map` com todos os que estão na cena, por `id`:

```ts
await people.add({ seed: 4 }, { id: 'host', at: [1, 0, 0] })
people.humans.get('host')?.do('turn', { to: 0 })

for (const human of people.humans.values()) human.look(null)
```

Sem um `id` seu, elas se chamam `human-1`, `human-2` e assim por diante.
Um `id` já usado gera um erro.

## Uma tela de carregamento e pessoas criadas antes

`prepare` cria pessoas sem mostrar, para que elas apareçam na hora em que você pedir.
Aqui, `scene` é a sua cena, ou `studio.scene`:

```ts
await people.prepare([{ seed: 7 }], { scene })
const first = await people.add({ seed: 7 })

people.prepare([{ seed: 8 }, { seed: 9 }], { scene }).catch(console.error)
```

Espere só pela primeira pessoa e mostre a página.
As outras duas são criadas no worker enquanto alguém já usa a página.
Dê uma `seed` a cada uma e, depois, as mesmas opções a `add`.
Se for adicioná-las com `clothes`, informe as mesmas `clothes` em `prepare`: senão elas são criadas de novo.

Para colocar uma pessoa preparada no lugar de alguém que já está na cena, passe a pessoa inteira a `change`, porque as opções dele não aceitam seed:

```ts
const next = createPerson({ seed: 8 })
await people.prepare([next], { scene, clothes: ana.clothes })
await people.change(ana, next)
```

A nova pessoa mantém o conjunto que você pediu, com as peças, as estampas e as cores que escolheu.
Passe `ana.clothes` a `prepare` para deixar esse conjunto pronto para `change`.

Com `scene`, a placa de vídeo também fica preparada, e nada trava por um momento quando elas aparecem.
As três últimas ficam guardadas, ou quantas você pedir em uma chamada, e cada uma é usada uma vez.

`progress` diz o quanto uma chamada já avançou, de 0 a 1.
`People.create` também recebe um, então os dois cabem em uma só barra:

```ts
const bar = document.querySelector('progress')!
const people = await People.create({ renderer, camera, progress: ({ share }) => (bar.value = share / 2) })
await people.prepare([{ seed: 7 }], { scene, progress: ({ share }) => (bar.value = 0.5 + share / 2) })
await people.add({ seed: 7 })
bar.remove()
```

## Mostrar a primeira pessoa antes

Dois passos encurtam a espera pela primeira pessoa de uma página.
`early` inicia os workers e busca os arquivos de dados enquanto o three.js ainda carrega, então chame no primeiro script da página:

```ts
import { early } from 'humanbuilder3d/early'

early()
```

O próximo `People.create` continua do que `early` começou.
Se você passa `base` ou `worker` para `People.create`, passe os mesmos para `early`.
`worker` precisa ser a mesma função, então deixe-a em um arquivo que os dois importem.

Com `sooner`, `prepare` não espera as roupas e as pálpebras aprenderem a se mover:

```ts
await people.prepare([{ seed: 7 }], { scene, sooner: true })
const ana = await people.add({ seed: 7 })

await ana.ready
ana.do('walk', { heading: 0 })
```

Até `ana.ready`, a pessoa fica de pé, respira e olha em volta, mas não pisca.
O que chega depois não muda nada na imagem de quem está parado.
Espere `ready` antes de mandar andar: antes disso a roupa é ajustada de novo a cada quadro, o que é lento.

## Mudar de ideia

Passe um `signal` quando talvez você não queira mais a pessoa antes de ela ficar pronta:

```ts
const waiting = new AbortController()
people.add({ seed: 5 }, { signal: waiting.signal }).catch((error) => {
  if (error.name !== 'AbortError') throw error
})
waiting.abort()
```

A promise rejeita, e o worker segue com a próxima pessoa.
Depois que alguém está na cena, o sinal não faz nada.

## Tirar alguém da cena

```ts
const guest = await people.add({ seed: 6 }, { at: [1, 0, 0] })
people.remove(guest)
```

`remove` libera o que a pessoa usava na placa de vídeo.
Tirar `guest.object` da cena não libera.
Uma pessoa removida não pode voltar, mas `people.add(guest.person)` cria a mesma pessoa de novo.

Quando a cena acaba, encerre também o worker:

```ts
people.dispose()
studio.dispose()
```

`dispose` remove todo mundo.
Quem ainda estava sendo criado é rejeitado com um erro.

Crie um único `People` por cena e adicione todos a ele, porque cada um inicia os seus próprios workers e carrega os dados.

## Quanto custa

Estes números foram medidos em um Mac ocupado com outras tarefas.
Nada foi medido em celular.

| O quê | Custo |
| --- | --- |
| Os dados, uma vez | cerca de 6 MB, mais 1,3 MB do worker |
| Criar uma pessoa | de 1,7 a 1,9 segundo, quase tudo no worker, então a página continua |
| Cabelo, sobrancelhas, cílios e barba de uma cabeça vista de perto | de 42.400 a 56.900 triângulos e de 5,7 a 7,2 MB, em três cabeças com uma versão anterior do cabelo |
| Mover e desenhar uma pessoa inteira, por quadro | não medido |
| Quantas pessoas cabem em uma cena | não medido |

Teste a sua própria cena no aparelho mais lento que você quer atender.
Isto mostra quanto tempo leva para mover todo mundo:

```ts
const from = performance.now()
people.step(1 / 60)
console.log(`${(performance.now() - from).toFixed(1)} ms for ${people.humans.size}`)
```

A placa de vídeo fica de fora dessa conta, então observe também a taxa de quadros.
Quem volta à imagem também fica de fora, porque a pele e a roupa dessa pessoa são calculadas durante o desenho daquele quadro.
Quando um corte traz muita gente para perto da câmera de uma vez, esse quadro demora mais do que os seguintes.

## Distância

Quem aparece pequeno na imagem é desenhado com menos triângulos, e você não precisa ligar nada.
Aqui quatro pessoas se aproximam em uma cena sua, porque o fundo do estúdio as esconderia:

```ts
for (const [i, seed] of [11, 12, 13, 14].entries()) {
  const guest = await people.add({ seed }, { at: [i - 1.5, 0, -12 * i] })
  guest.do('walk', { heading: 0 })
}
```

Quanto mais longe a pessoa está, mais leve é a versão, até ela chegar mais perto.

| Versão | Altura da pessoa na tela | Triângulos de pele, roupa e sapatos |
| --- | --- | --- |
| De perto | acima de 560 pontos | cerca de 52.000 |
| Reduzida | de 125 a 560 pontos | cerca de 10.600 |
| Distante | abaixo de 125 pontos | cerca de 3.100 |

São os pontos físicos da tela, não os pixels do CSS.
Na volta a troca acontece um pouco depois, em 145 e em 620 pontos, para ninguém piscar entre duas versões.
Com várias câmeras, decide a que vê a pessoa maior, e quem diminui só troca depois de um ou dois segundos.
As sombras não contam, seja qual for a luz.
As três são a mesma pessoa, com os mesmos ossos e a mesma roupa, então ela continua andando durante a troca.
A roupa e as dobras da pele de quem está pequeno só são refeitas quando ficariam meio ponto fora do lugar.

A versão mais leve poupa trabalho em cada imagem, mas não poupa memória nem download.
Com uma `OrthographicCamera`, todos ficam na versão de perto.

## Fora da imagem

Quem nenhuma câmera vê continua como antes: anda, chega, carrega coisas e sobe escadas, as promessas terminam no mesmo instante, e `at`, `has` e os ossos ficam em dia.
O que espera é a parte cara, ou seja, as dobras da pele, a roupa, as pálpebras e o cabelo que se apoia nelas.
Ela é calculada no primeiro quadro que mostra a pessoa, antes do desenho, então a pessoa já aparece certa nesse quadro.

Você não precisa ligar nada, e estas pessoas contam como vistas:

- quem está na imagem de qualquer câmera, inclusive de um retrato, de um espelho ou de uma `OrthographicCamera`;
- quem está fora da imagem, mas pode projetar a sombra dentro dela.

Quem está com `human.object.visible = false` também espera, até você mostrar a pessoa de novo.

Quem você tira da cena, ou está em uma cena que você parou de desenhar, pode continuar custando o mesmo que na imagem, porque nenhuma câmera pergunta mais por essa pessoa: use também `people.object.visible = false`.
Quem está em um `BundleGroup` é sempre calculado.

Um mapa de sombra que o three.js guarda (`shadow.autoUpdate = false`) ou divide entre duas imagens do mesmo quadro mostra quem está fora da primeira imagem como foi visto pela última vez.
Duas imagens dividem o mapa quando saem do mesmo objeto de câmera, então use um para cada imagem. Um espelho pode dividir o mapa da imagem em que aparece.

Se você lê a geometria por conta própria, por exemplo para exportar, lançar um raio ou medir uma caixa precisa, quem está fora da imagem ainda tem as dobras e a roupa da última vez em que foi visto.
Em uma cena que nunca foi desenhada, todos são calculados a cada passo.

## Uma multidão

`Crowd` desenha uma rua cheia em duas chamadas de desenho, sejam vinte pessoas ou mil, e em mais duas para uma luz com sombras.
Elas são mais simples que as pessoas de `People`.
São 24 pessoas diferentes, adultas, de camiseta e calça comprida, que ficam paradas, começam a andar, andam e param, e o rosto delas não se mexe.
A aparência é boa até cerca de 140 pontos de altura na tela.
Mais perto do que isso, use `People`; a mesma cena aceita os dois.

O pacote não traz essas 24 pessoas, porque a maioria das páginas não precisa delas.
Gere o arquivo uma vez, em uma cópia do repositório:

```sh
git clone https://github.com/tupizz/humanbuilder3d
cd humanbuilder3d
npm install
CROWD_ENGINE=. node tools/crowd/build.ts --street --walking --out out/walking
node tools/crowd/pack.ts out/walking out/street
```

Coloque o `street.bin` de `out/street` onde a sua página o encontre, aqui na pasta `public`.
Ele tem 1,2 MB, ou 0,7 MB com Brotli.
`mhr.txt`, `gnm-head.txt`, `data.txt` e `LICENSE-CMU.txt` precisam ir junto, porque as pessoas e o movimento delas vêm do trabalho de outros.

Este é um programa inteiro com 200 pessoas:

```ts
import { Crowd } from 'humanbuilder3d/crowd'
import * as THREE from 'three/webgpu'

const renderer = new THREE.WebGPURenderer({ canvas: document.querySelector('canvas')!, antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.setSize(innerWidth, innerHeight)
renderer.shadowMap.enabled = true

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.5, 300)
scene.background = new THREE.Color('#b9cbd6')
camera.position.set(0, 9, 0)
camera.lookAt(0, 0, -36)

const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: '#9b978f' }))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
const sun = new THREE.DirectionalLight('#fff0dc', 3)
sun.position.set(-50, 90, -10)
sun.target.position.set(0, 0, -45)
sun.castShadow = true
sun.shadow.mapSize.set(4096, 4096)
Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, far: 220 })
scene.add(ground, sun, sun.target, new THREE.HemisphereLight('#dfeaf2', '#8d8272', 2))

const crowd = await Crowd.create({ renderer, camera, data: '/street.bin', most: 200 })
scene.add(crowd.object)
for (let i = 0; i < 200; i++) {
  const lane = i % 20
  crowd.add({ at: [lane * 1.5 - 14.25, 0, -20 - Math.floor(i / 20) * 6], facing: lane % 2 ? 0 : Math.PI, moves: [lane % 3 ? 'walk' : 'stand'], since: Math.random() * 4 })
}

let last = 0
renderer.setAnimationLoop((ms) => {
  crowd.step(Math.min(ms - last, 100) / 1000)
  last = ms
  renderer.render(scene, camera)
})
```

`most` diz quantas pessoas cabem, e `add` gera um erro quando não há mais lugar.
Sem `person`, cada uma é a próxima das 24.
`since` faz cada uma começar em um momento diferente, para que os passos não saiam juntos.
Com `camera`, quem tem menos de 54 pontos de altura é desenhado com menos triângulos.

`crowd.step` move todo mundo, e quem entrou ou saiu aparece depois dele.
No Node, em uma máquina Linux ocupada com outras tarefas, ele levou 0,13 ms com 200 pessoas e 0,67 ms com 1.000.

Diga a alguém o que fazer com `play`:

```ts
const [one] = crowd.people
crowd.play(one, ['start-left', { clip: 'walk', turns: 4 }, 'stop', 'stand'])

setTimeout(() => crowd.remove(one), 10_000)
```

Os clipes de `street.bin` são `stand`, `walk-slow`, `walk`, `walk-fast`, `start-left`, `start-right` e `stop`.
Cada um começa quando o anterior termina, e o último continua.
Comece a andar com `start-left` ou `start-right` e termine com `stop`, senão as pernas dão um salto.

Quem anda segue andando para sempre.
Isto traz as pessoas do exemplo de volta para a outra ponta:

```ts
setInterval(() => {
  for (const one of crowd.people) {
    const [x, , z] = one.at
    if (z > -14) crowd.play(one, ['walk'], { at: [x, 0, -80], now: true })
    if (z < -80) crowd.play(one, ['walk'], { at: [x, 0, -14], now: true })
  }
}, 500)
```

`crowd.dispose()` libera tudo o que a multidão usava.
Do que `Crowd` é feito, e como desenhar com um renderizador seu, está em [crowd.md](../../crowd.md), em inglês.
