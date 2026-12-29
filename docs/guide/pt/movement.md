# Movimento

Diga a alguém o que fazer com `do`:

```ts
const job = ana.do('walk', { to: [0, 0, 1.5] })
```

A ordem começa na hora e toma o lugar da anterior.
Ela só avança enquanto `people.update` ou `people.step` roda.

## Lugares e direções

Um lugar é `[x, y, z]` em metros.
A câmera do estúdio fica em +Z, um pouco para o lado, então para o visitante +X fica à direita e +Z chega mais perto.
Uma direção é um ângulo em radianos: 0 olha para +Z, e `Math.PI / 2` olha para +X.
De um lugar a outro, o ângulo é `Math.atan2(x2 - x1, z2 - z1)`.

Deixe `people.object` no meio da sua cena, sem girar.
Assim, esses lugares são os mesmos da sua cena.

## Andar

Ande até um lugar ou em uma direção:

```ts
ana.do('walk', { to: [1, 0, 1] })
ana.do('walk', { heading: Math.PI / 2, speed: 1.2 })
ana.do('walk')
```

- Com `to`, a pessoa anda até lá, desacelera e para. Conte com uma diferença de até 0,4 m do lugar exato.
- Com `heading`, ela anda naquela direção até você dizer outra coisa.
- Sem nenhum dos dois, ela anda para onde está virada.

`to` e `heading` juntos geram um erro.

`speed` é em metros por segundo, de 0.2 a 2.5.
Sem esse valor, cada pessoa tem o seu próprio passo.
Abaixo de 0.45, ela anda a cerca de 0.45 e, um pouco acima de 2, dependendo do comprimento das pernas, ela corre.

`to` também pode ser outra pessoa ou qualquer objeto com um `at`.
O lugar é lido de novo conforme se move, e a ordem termina quando ele para e a pessoa está lá:

```ts
const leo = await people.add({ seed: 12, sex: 'male' }, { at: [2, 0, 0] })
leo.do('walk', { to: [2, 0, 1] })
ana.do('walk', { to: { get at(): Vec3 { return [leo.at[0] - 0.8, 0, leo.at[2]] } } })
```

Aqui ela anda até um lugar a 0,8 m do Leo, ao lado dele.
Mantenha pelo menos essa distância, porque o último passo pode terminar a até 0,4 m do lugar, e comece mais longe do que isso.
O TypeScript precisa do tipo aqui, e ele vem do mesmo pacote: `import type { Vec3 } from 'humanbuilder3d/three'`.
Com `to: leo`, Ana esbarraria nele, porque as pessoas não enxergam umas às outras, nem paredes ou móveis.
Para contornar alguma coisa, dê um lugar depois do outro.

## Virar

`turn` recebe um lugar ou uma direção, e a pessoa vira sem sair do lugar:

```ts
await ana.do('turn', { to: [2, 0, 2] }).done
await ana.do('turn', { to: 0 }).done
```

## Esperar o fim

`do` devolve uma tarefa, um `Job`.
`job.done` resolve com `'done'` ou `'interrupted'` e nunca rejeita:

```ts
const how = await ana.do('walk', { to: [0.5, 0, 0.5] }).done
if (how === 'done') ana.do('turn', { to: 0 })
```

Uma ordem é interrompida quando outra começa, e também por `place`, `people.change` e `people.remove`.
`job.status` diz o mesmo sem esperar.

Uma caminhada com `heading` não tem fim próprio, então o seu `done` espera até que outra coisa comece.
Não espere por ele antes de dar a próxima ordem.

## Parar

```ts
const walk = ana.do('walk', { heading: 0 })
walk.stop()
await ana.stop().done
```

`walk.stop()` encerra aquela ordem e não faz nada se ela já acabou.
`ana.stop()` encerra o que ela estiver fazendo, e o seu `done` resolve quando ela está parada em pé.
Ninguém para em um instante: antes, a pessoa dá os últimos passos.

## Colocar alguém em um lugar

`at` e `facing` dizem onde a pessoa começa:

```ts
const maria = await people.add({ seed: 21 }, { at: [-1, 0, 0], facing: Math.PI / 2 })
maria.place({ at: [-1, 0, 1], facing: 0 })
```

`place` muda a pessoa de lugar na hora, sem andar, e ela fica em pé.

Para saber onde alguém está, leia a própria pessoa:

```ts
console.log(ana.at, ana.facing, ana.speed, ana.doing)
```

Não leia `ana.object.position`: esse valor fica no lugar onde ela foi colocada, enquanto o corpo se afasta dali andando.
Para prender uma etiqueta nela ou seguir a pessoa com a câmera, copie `ana.at` a cada quadro.

## Correr, agachar e escadas

```ts
ana.do('run', { heading: 0 })
ana.do('crouch')
await ana.do('stairs', { direction: 'up', count: 5 }).done
```

Como o andar, esses movimentos vêm de gravações de pessoas reais, ajustadas ao corpo de cada pessoa.
A corrida está pronta desde o começo.
Os arquivos para agachar e para a escada chegam com a primeira ordem, e a pessoa fica de pé até eles chegarem.
Para buscar antes, use `bring`:

```ts
await people.bring('crouch')
await people.bring('stairs')
```

A escada não é desenhada para você: `ana.stairs` diz onde ficam os degraus.
A escada é experimental. As opções estão na [referência](../../api.md#actions), em inglês.
