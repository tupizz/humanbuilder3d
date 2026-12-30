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

A pessoa nova fica com as cores de roupa de quem ela substitui, por isso é preparada com as mesmas.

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
| Reduzida | de 125 a 560 pontos | cerca de 11.900 |
| Distante | abaixo de 125 pontos | cerca de 3.300 |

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

Multidões estão nos planos.
