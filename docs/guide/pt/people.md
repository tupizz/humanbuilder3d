# Criar pessoas

Chame `people.add` com o que você sabe sobre a pessoa e deixe o resto de fora:

```ts
const leo = await people.add({ seed: 12, sex: 'male', age: 52, height: 1.82, weight: 90 }, { at: [1, 0, 0] })
```

O primeiro objeto diz quem é a pessoa.
O segundo diz onde ela fica, e também aceita `facing`, `clothes`, `id` e `signal`.

O código daqui continua o de [Comece em cinco minutos](start.md), onde `people` e `ana` foram criadas.
As funções usadas, como `describe`, `weightLimits` e `toQuery`, vêm de `humanbuilder3d/three`, assim como `People`.

Todas as pessoas são adultas, de 18 a 90 anos.
A página [Options of a person](../../parameters.md), em inglês, lista cada opção com a sua faixa, e um valor fora da faixa gera um erro que diz qual é ela.

## A seed

A seed é um número inteiro, e tudo o que você deixa de fora é sorteado a partir dela: rosto, pele, cabelo, proporções, roupas e também sexo, idade e altura.
As mesmas opções com a mesma seed dão sempre a mesma pessoa, dentro de uma mesma versão da biblioteca.
Uma versão posterior pode sortear outra pessoa a partir da seed sozinha.
Para conservar uma pessoa, salve o [personagem](../../character.md), em arquivo ou em link: ele guarda o que foi sorteado.
O endereço curto de `toQuery` guarda só a seed e o que é diferente dela.

Se você também deixa a seed de fora, `people.add` conta: a primeira pessoa recebe 1, a segunda 2, e assim por diante.
Uma página que adiciona pessoas na mesma ordem mostra as mesmas pessoas depois de recarregar.
Para ter alguém diferente a cada vez, sorteie o número você mesmo:

```ts
const stranger = await people.add({ seed: Math.floor(Math.random() * 2 ** 32) }, { at: [-1, 0, 0] })
```

Informe `sex` quando der uma altura ou um peso.
As faixas de mulheres e homens são diferentes e, sem essa informação, é a seed que decide qual delas vale.

## Peso, gordura e músculo

Os três descrevem o mesmo corpo, então informe no máximo dois.
O terceiro é calculado, e os três juntos geram um erro.

| Você informa | O que acontece |
| --- | --- |
| `weight` | Gordura e músculo acompanham, como costuma ser com esse peso |
| `weight` e `fat` | O músculo é o que sobra |
| `weight` e `muscle` | A gordura é o que sobra |
| `fat`, `muscle` ou os dois | O peso acompanha |

`fat` é uma parte do peso, então 0.3 significa 30%.
`muscle` é o índice de massa livre de gordura: o peso sem a gordura, em quilos, dividido pelo quadrado da altura em metros.

Os pesos possíveis dependem da altura e do sexo:

```ts
const [lightest, heaviest] = weightLimits(ana.person)
console.log(`${weigh(ana.person).toFixed(1)} kg, from ${lightest.toFixed(1)} to ${heaviest.toFixed(1)}`)
```

Se você também informa `fat` ou `muscle`, menos pesos são possíveis, e o erro diz quais são.

## Mudar alguém

`people.change` recebe as mesmas opções, menos a seed, porque outra seed é outra pessoa:

```ts
await people.change(ana, { height: 1.75 })
await people.change(ana, { weight: 72 }, { shirt: '#54677f' })
```

O que você não menciona fica como está.
Duas consequências passam despercebidas com facilidade:

- Quando você muda a altura, a gordura e o músculo ficam, então o peso muda junto.
- `origins` substitui a mistura inteira, enquanto `skin`, `proportions` e `hair` mudam só os nomes que você informa.

Uma mudança refaz o corpo e encerra o que a pessoa estava fazendo.
Depois ela fica em pé no mesmo lugar, então mande andar de novo se ela deve continuar.
O que ela olha continua o mesmo.
Se só as cores da roupa mudam, o corpo fica e a pessoa segue com o que estava fazendo.

Passe uma pessoa inteira no lugar das opções, e outra pessoa fica ali: `people.change(ana, createPerson({ seed: 8 }))`.

## Criar controles deslizantes

`describe()` devolve as opções como dados simples, com nome, faixa e unidade:

```ts
const { person: fields } = describe()

for (const name of ['age', 'height', 'fat', 'muscle'] as const) {
  const field = fields.find((f) => f.name === name)!
  const [min, max] = (ana.person.sex < 0.5 ? field.female : field.male)!
  const slider = document.createElement('input')
  Object.assign(slider, { type: 'range', min, max, step: 'any', title: field.about })
  slider.value = String(ana.person[name])
  slider.addEventListener('change', () => people.change(ana, { [name]: slider.valueAsNumber }).catch(console.error))
  document.body.append(slider)
}
```

Se o seu canvas ocupa a janela inteira, dê `position: fixed` aos controles, senão eles ficam abaixo dele.

`weight` não tem faixa nesses dados, porque ela depende da altura. Pegue a faixa em `weightLimits` e leia de novo depois de cada mudança:

```ts
const weight = document.createElement('input')
const range = () => {
  const [min, max] = weightLimits(ana.person)
  Object.assign(weight, { type: 'range', min: Math.ceil(min), max: Math.floor(max), step: 1 })
  weight.value = String(Math.round(weigh(ana.person)))
}
range()
weight.addEventListener('change', () => people.change(ana, { weight: weight.valueAsNumber }).then(range, console.error))
document.body.append(weight)
```

O exemplo escuta `change`, que chega quando a pessoa solta o controle.
Cada mudança cria uma pessoa inteira. De várias seguidas só a última aparece, e as promises das anteriores resolvem do mesmo jeito.

Para o corpo seguir o dedo, chame `hold` uma vez e escute `input`:

```ts
const slider = document.querySelector<HTMLInputElement>('#weight')!
people.hold(ana)
slider.addEventListener('input', () => people.change(ana, { weight: slider.valueAsNumber }).catch(console.error))
```

Enquanto o dedo se move, aparece uma versão aproximada, com o cabelo e a roupa que a pessoa já tem. O corpo exato vem quando o dedo para.
`hold` inicia mais um worker, e só uma pessoa por vez pode seguir o dedo.
Esse worker leva cerca de meio segundo para abrir os arquivos. Se alguém pode mexer no controle assim que a pessoa aparece, use `People.create({ renderer, camera, hold: true })`, e ele abre os arquivos enquanto a primeira pessoa é feita.
Ele também faz as roupas dessa pessoa em outros pesos. Elas são feitas no primeiro toque, ou quando ninguém espera por mais nada. Até ficarem prontas, em cerca de um segundo, a roupa pode ficar um pouco larga ou justa depois de uma grande mudança de peso.

## Salvar alguém em um endereço

`toQuery` escreve uma pessoa como um texto curto, com a seed e o que é diferente dela:

```ts
const url = new URL(location.href)
url.searchParams.set('person', toQuery(ana.person))
history.replaceState(null, '', url)
```

`fromQuery` cria a pessoa de novo:

```ts
const saved = new URLSearchParams(location.search).get('person')
const human = await people.add(saved ? fromQuery(saved) : { seed: 7 })
```

O texto guarda a pessoa, e não as cores da roupa, o lugar ou o que ela estava fazendo.
Para guardar também a roupa, um nome, o humor e o que ela faz, salve um [personagem](../../character.md), em arquivo ou em link.

`fromQuery` ignora o que não entende e mantém idade, altura, gordura e músculo dentro das suas faixas.
Ele não confere os números da pele e das proporções.

Um endereço que a demonstração escreveu antes da versão 0.1.0, como `?s=7`, ainda dá a mesma pessoa daquele tempo.
Para ela, escreva `fromQuery('s=7')`, porque `{ seed: 7 }` é quem a seed dá hoje.

## O registro completo

`ana.person` é um objeto simples com todos os valores preenchidos, inclusive os que foram sorteados.
Você pode transformar esse objeto em JSON, guardar e passar para `people.add` no lugar das opções:

```ts
const text = JSON.stringify(ana.person)
const twin = await people.add(JSON.parse(text) as typeof ana.person, { at: [1, 0, 0] })
```

`createPerson` e `changePerson` criam esse registro sem uma cena, também no Node, quando você importa as duas de `humanbuilder3d`:

```ts
import { changePerson, createPerson, weigh } from 'humanbuilder3d'

const before = createPerson({ seed: 7, sex: 'female', height: 1.68, weight: 64 })
const after = changePerson(before, { weight: 72 })
console.log(weigh(before), weigh(after))
```

`people.add` não confere um registro como confere as opções.
Mude o registro com `changePerson`, e não à mão.
