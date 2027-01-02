# Rosto, pele, cabelo e roupas

A seed sorteia tudo isso.
Informe só o que você quer decidir:

```ts
const maria = await people.add(
  {
    seed: 21,
    sex: 'female',
    age: 38,
    origins: { africa: 2, europe: 1 },
    skin: { melanin: 0.6 },
    hair: { type: 'coily', style: 'afro', color: 'black' },
  },
  { at: [1, 0, 0], clothes: { shirt: '#c4b69e', trousers: '#38445a' } },
)
```

## Rosto

`origins` pesa na forma do rosto e no tom de pele padrão, na direção de `europe`, `africa`, `americas`, `eastAsia` ou `westAsia`.
Só a proporção entre os números conta, então `{ africa: 2, europe: 1 }` são duas partes para uma.
As regiões que você não menciona não pesam nada.
`eastAsia` e `americas` usam a mesma forma de rosto.
Para escolher o tom de pele, use `skin.melanin`.

Os rostos de duas pessoas da mesma origem costumam diferir mais do que os rostos típicos de duas origens.
Idade, sexo e peso também aparecem no rosto.

### Um traço de cada vez

Para encontrar um rosto, experimente outras seeds.
Para mudar um traço do rosto que você já tem, informe o nome dele em `face`:

```ts
await people.change(ana, { face: { noseTip: 1.2, chin: -0.8 } })
```

| Nome | Para mais |
| --- | --- |
| `width`, `jaw`, `cheeks` | Rosto, mandíbula e maçãs mais largos |
| `forehead` | Testa mais saliente |
| `chin` | Queixo mais para a frente |
| `noseWidth`, `noseBridge`, `noseTip`, `noseProfile` | Narinas mais largas, ponte mais alta, ponta mais arrebitada, nariz mais saliente |
| `eyes`, `eyeSpacing` | Olhos mais abertos, olhos mais afastados |
| `brows`, `browArch` | Sobrancelhas mais altas, sobrancelhas mais arqueadas |
| `mouth`, `lips` | Boca mais larga, lábios mais cheios |

Os números contam desvios padrão, de -2,5 a 2,5.
A seed sorteia um para cada traço, e você os lê em `human.character.person.face`.
O que você escreve substitui o número da seed: 0 é o traço sem nada acrescentado, e não o que a pessoa tinha.
Para voltar ao de antes, guarde o número antes de mudar.
Um número deixa os outros traços onde estão.
`brows`, `browArch` e `forehead` dividem a pele sobre a pálpebra: um sozinho vai até o fim, e os três no mínimo descem um pouco menos que a soma.

`sides` faz o lado esquerdo do rosto diferir do direito: `brows` na altura, `lids` na abertura dos olhos e `smile` em qual canto da boca sai primeiro.
Vai de -1 a 1: para mais, favorece o lado esquerdo da pessoa, e 0 deixa os dois iguais.
Expressões fortes e o piscar desfazem a diferença.

Não há opção para a cor dos olhos.

## Pele

| Opção | De 0 a 1 |
| --- | --- |
| `melanin` | O quanto a pele é escura |
| `blood` | O quanto é avermelhada |
| `tan` | Quanto sol ela tomou, uma mudança leve |

Existe também `freckles`, de 0 a 1. O valor fica guardado com a pessoa, mas a pele ainda não mostra sardas.

Em `people.add`, as origens puxam o tom para mais claro ou mais escuro quando você não informa `melanin`.
Em `people.change`, não: a pessoa mantém a pele, e quem muda `skin` é você.

## Cabelo

`style` dá o nome de um corte, e `type` diz como o cabelo cresce.
Informe os dois.
Se você informa só o corte, a seed ainda sorteia o tipo, e um afro pode sair feito de cabelo liso.

Estes cortes parecem prontos, com os tipos para os quais cada um foi feito:

| Tipo | Cortes |
| --- | --- |
| `straight`, `wavy` | `crop`, `brushed`, `sidepart`, `slickback`, `quiff`, `pixie`, `bob`, `lob`, `long` |
| `straight`, `wavy`, `curly` | `crewcut`, `ponytail`, `bun` |
| `curly` | `curlytop`, `curlycrop`, `rounded` |
| `coily` | `coilfade`, `coils`, `afro`, `boxbraids`, `cornrows`, `locs` |

Os [outros cortes](../../parameters.md#hair-styles) são experimentais: funcionam, mas ainda parecem inacabados.
Se você não informa nem corte nem comprimento, a seed só sorteia cortes prontos.
`describe().finishedStyles` traz a lista para o seu próprio menu.

`length` pede qualquer corte pronto daquele comprimento, por exemplo `short` ou `bald`.
Quando não há nenhum para aquele tipo de cabelo, vem o corte pronto de comprimento mais próximo: `long` em cabelo crespo dá `afro`.
`shaved` sempre dá `buzz`, o único que existe, embora ainda seja experimental.
Um `style` vale mais do que um `length`, mesmo quando o corte foi definido antes.
Desfaça o corte para mudar pelo comprimento:

```ts
await people.change(ana, { hair: { style: 'bob' } })
await people.change(ana, { hair: { style: undefined, length: 'bald' } })
```

### Dentro de um corte

Duas pessoas com o mesmo corte não ganham o mesmo cabelo.
Estes números, também em `hair`, mudam o cabelo sem trocar o corte:

| Nome | Faixa | O que muda |
| --- | --- | --- |
| `part`, `partAngle` | -1 a 1 | Onde fica a risca, da direita para a esquerda da pessoa, e para onde ela segue: -1 cruza a cabeça, 1 vai reto para trás |
| `waveSize`, `waveRate` | -1 a 1 | A largura das ondas e dos cachos, e a distância entre eles |
| `volumeTop`, `volumeSides`, `volumeBack` | -1 a 1 | Quanto o cabelo se afasta da cabeça em cada região |
| `fall` | -1 a 1 | Cabelo leve se afasta, cabelo pesado cai rente |
| `layering` | 0 a 1 | Quanto alguns grupos de mechas são mais curtos |
| `taper` | -1 a 1 | Mechas retas ou afiladas na ponta |
| `tips` | 0 a 1 | Quanto as pontas são desiguais |
| `clumps` | -1 a 1 | Quanto as mechas vizinhas ficam juntas |

```ts
await people.change(ana, { hair: { part: -0.6, volumeTop: 0.5 } })
```

O número que um corte não mostra fica guardado para o próximo e não muda nada neste: cabeça raspada não tem risca, cabelo liso não tem ondas e tranças só usam a risca.
Trocar o corte mantém o rosto e os números.
Num controle deslizante, a maioria das mechas fica no lugar de um passo para o outro. Algumas mudam de comprimento ou passam a cair para outro lado, principalmente quando você move a risca.

`color` recebe um nome, como `darkbrown`, `blond` ou `gray`.
`gray` é uma cabeça inteira de cabelo grisalho.
Com as outras cores, algumas pessoas ganham fios brancos conforme envelhecem, e a seed diz quem.

## Barba

`beard` funciona em homens, o que aqui significa um `sex` de 0.5 ou mais.
Mulheres não ganham barba, e não há erro.
A seed sorteia nenhuma barba, barba por fazer ou barba curta.
`full`, `mustache` e `goatee` precisam ser pedidas, porque ainda não parecem prontas.

```ts
const joao = await people.add({ seed: 12, sex: 'male', hair: { type: 'wavy', style: 'sidepart', beard: 'short' } }, { at: [-1, 0, 0] })
```

## Roupas

A roupa padrão tem camiseta, calça e sapatos fechados.
Na ficha, escolha as peças, as cores e as estampas de cada pessoa.
A lista completa está na [documentação da ficha](../../character.md).

```ts
const outfit = createCharacter({
  person: ana.person,
  clothes: {
    top: { piece: 'turtleneck', color: '#136766', pattern: 'stripes' },
    bottom: { piece: 'shorts', color: '#334260', pattern: 'plaid' },
    socks: { piece: 'knee', color: '#f1dfb6' },
    shoes: { piece: 'boots', color: '#8e482b' },
  },
})
await people.change(ana, {}, clothesOf(outfit))
```

Para mudar só uma cor, use `shirt`, `trousers` ou `shoes` com uma cor que o three.js aceite.

Em `people.add`, as cores vão no segundo objeto, como `clothes`.
Em `people.change`, elas são o terceiro argumento:

```ts
await people.change(ana, {}, { shirt: 'navy' })
```

Isso mantém a pessoa e muda só a camisa, já no próximo quadro.
Pessoas com cores diferentes usam os mesmos shaders, então uma cor nova não compila nada.
`ana.clothes` guarda o conjunto que você pediu, com as peças, as estampas e as cores que escolheu.
Para ver o conjunto completo, inclusive as cores que a semente sorteou, leia `ana.character.clothes`.
