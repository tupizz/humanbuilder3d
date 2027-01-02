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

## Acenar, apontar e conversar

Para acenar a caminho de um lugar, dê primeiro a ordem de andar.

```ts
ana.do('walk', { to: [0, 0, 4] })
const greeting = ana.do('wave', { side: 'left', width: 0.6 })
```

Ao chegar, Ana para de andar e continua acenando.
Se Ana estiver correndo (`run`), um aceno sem velocidade cancela a corrida e ela freia, mesmo que já esteja andando nos últimos metros.
Quando começa o aceno, a tarefa de andar termina com `'interrupted'`.
Para encerrar o aceno, chame `greeting.stop()`.
A amplitude (`width`) vai de 0 para um aceno discreto a 1 para um aceno amplo.
Com `ana.do('wave', { speed: 1.3 })`, Ana já sai andando e acenando.

```ts
const marker = { at: [2, 1.4, 3] as Vec3 }
ana.do('point', { to: marker })
```

Para mover o alvo, mude `marker.at`.
Ana olha para o alvo, levanta um braço e vira os pés quando ele sai do alcance.
Enquanto aponta, Ana olha para o alvo mesmo que `ana.look` indique outro lugar.
Depois da primeira posição válida, se uma coordenada faltar ou deixar de ser um número finito, Ana usa a última posição válida até receber outra.

Para uma pessoa gesticular enquanto fala, use `ana.do('talk')`.
Para duas pessoas se alternarem, dê as duas ordens ao mesmo tempo.

```ts
const rui = await people.add({ seed: 19 }, { at: [0, 0, 2], facing: Math.PI })
ana.do('talk', { turn: 0 })
rui.do('talk', { turn: 1 })
```

Se trocar uma das pessoas, interrompa as duas tarefas e dê as duas ordens de novo no mesmo passo da simulação.
Acenar, apontar e conversar continuam até você interromper a tarefa ou dar outra ordem.
Enquanto o gesto se repete ou a pessoa mantém o braço apontado, a promessa `done` fica pendente.

Use `await people.bring('gesture')` para carregar os três gestos de uma vez.
Para carregar só um, passe `'wave'`, `'point'` ou `'talk'` a `people.bring`.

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
Quem tem algo nas mãos precisa largar antes de `place` e de `people.change`: até lá `place` dá erro, e `people.change` espera.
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
Para prender uma etiqueta nela ou seguir a pessoa com a câmera, copie `ana.center` a cada quadro: é onde está o corpo desenhado naquele quadro.
`ana.at` é onde ela está agora, até um sexagésimo de segundo à frente do desenho, e a câmera que o copia faz quem corre tremer.

## Pegar, levar e largar

```ts
const crate = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.28, 0.28), new THREE.MeshStandardMaterial({ color: '#b8956a' }))
crate.visible = false
scene.add(crate)
studio.onFrame(() => {
  if (!ana.has) return
  crate.visible = true
  crate.position.set(...ana.has.at)
  crate.quaternion.set(...ana.has.turn)
})

await ana.do('take', { thing: { size: [0.34, 0.28, 0.28], mass: 8 } }).done
await ana.do('walk', { to: [0.6, 0, 0.6] }).done
await ana.do('put').done
```

`size` são a largura, a altura e a profundidade em metros, e `mass` é o peso em quilos.
A coisa fica no chão, logo à frente dos pés, e quem desenha é você: `ana.has` diz onde ela está, desde que a pessoa vai buscá-la até ela voltar ao chão.
Antes e depois disso `ana.has` é `undefined`. A caixa aparece quando a pessoa vai buscá-la e fica onde ela a largar.

`to` diz como levar:

```ts
await ana.do('take', { thing: { size: [0.34, 0.28, 0.28], mass: 8 }, to: 'shoulder', side: 'left' }).done
await ana.do('put').done
await ana.do('take', { thing: { size: [0.08, 0.12, 0.08], mass: 1 }, to: 'hand' }).done
```

- `'belly'` é com as duas mãos, na frente da barriga. É o que acontece sem `to`.
- `'shoulder'` é em um dos ombros, para uma caixa de 25 cm de comprimento ou mais. Quem já tem uma caixa na frente da barriga leva ao ombro com `do('take', { to: 'shoulder' })`.
- `'hand'` serve para algo pequeno, em uma mão só.

Com as duas mãos ocupadas ninguém corre, agacha ou usa a escada, e `speed` não faz ninguém andar mais rápido do que se anda.
Com algo em uma mão só a pessoa corre e usa a escada, mas não agacha.
Na escada ninguém pega nem larga nada. Depois de um lance, faça a pessoa andar mais meio metro antes de pedir.
O que não dá para fazer termina como `'interrupted'`, e o que a pessoa estava fazendo continua.
Só para a largura e a profundidade de uma caixa ela para antes, porque isso depende de como está de pé.
`job.error.message` diz o motivo e, para o que é pesado ou grande demais, até quanto a pessoa consegue.
Esses movimentos vêm com os arquivos de agachar, então `people.bring('crouch')` os busca antes.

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
