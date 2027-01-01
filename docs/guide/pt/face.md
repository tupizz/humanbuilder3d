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
Não há opção para um traço isolado, como o nariz ou a cor dos olhos.
Para encontrar um rosto, mantenha as outras opções e experimente outras seeds.

Idade, sexo e peso também aparecem no rosto.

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
