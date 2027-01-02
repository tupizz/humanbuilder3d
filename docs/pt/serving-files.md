# Servir os arquivos de outro endereço

Além do código, a biblioteca carrega estes arquivos:

| Arquivo | Tamanho | O que é |
| --- | --- | --- |
| `dist/worker.js` | 1,3 MB | Cria as pessoas, fora da thread da página |
| `dist/data/*.bin`, cinco arquivos | 6 MB | As formas do corpo e da cabeça |
| `dist/data/gait.json`, `run.json` e `steps.json` | 221 kB | Como as pessoas andam, correm, começam e param |
| `dist/data/stairs.json` | 22 kB | Como sobem e descem escadas |
| `dist/data/acts.json` | 67 kB | Como agacham e levantam |
| `dist/data/wave.json` | 15,7 kB | Acenar |
| `dist/data/talk.json` | 106,6 kB | Conversar e ouvir |
| `dist/data/point.json` | 1,3 kB | Apontar |

`People.create` carrega o worker, as formas, a marcha, a corrida e os passos de partida e de parada.
Escadas, agachamento e cada gesto chegam com a primeira ordem que usa o arquivo.
Para adiantar a carga, passe `'stairs'`, `'crouch'`, `'wave'`, `'talk'` ou `'point'` a `people.bring`.
`people.bring('gesture')` carrega os três gestos de uma vez.

O Vite e o Next.js encontram esses arquivos sozinhos e colocam todos no seu build.
Um build do Vite contém o worker duas vezes. O navegador carrega um dos dois: o outro serve para uma biblioteca que vem de outro endereço.
Continue lendo se a sua ferramenta não faz isso, ou se os arquivos devem vir de um CDN.

## Dados de uma pasta sua

Copie a pasta `node_modules/humanbuilder3d/dist/data` para onde o seu site serve arquivos, por exemplo `public/data`.
Depois diga onde ela está:

```ts
const people = await People.create({ renderer, camera, base: '/data/' })
```

`base` também pode ser um endereço completo, como `https://cdn.example.com/humanbuilder3d/`.
Nesse caso, o servidor precisa enviar o cabeçalho `Access-Control-Allow-Origin`.

Copie a pasta de novo quando atualizar a biblioteca, porque o código e os dados andam juntos.
Quando o conteúdo de um arquivo muda, o nome ganha outro número, como `head-2.bin` depois de `head-1.bin`, e assim nenhum cache entrega um arquivo velho ao código novo.
Copie os arquivos novos ao lado dos antigos, e as páginas abertas com a versão anterior continuam funcionando.
Sem o arquivo novo, `People.create` falha com `head-2.bin was not found` e diz para copiar a pasta de novo.

## Um worker de uma pasta sua

Copie `node_modules/humanbuilder3d/dist/worker.js` para a sua pasta pública e crie o worker você mesmo:

```ts
const people = await People.create({
  renderer,
  camera,
  base: '/data/',
  worker: () => new Worker('/worker.js', { type: 'module' }),
})
```

A biblioteca chama essa função duas ou três vezes, porque trabalha em várias threads, então devolva um worker novo a cada vez.

Copie também o `worker.js` de novo quando atualizar a biblioteca.
Se o navegador ou um CDN guarda os arquivos por muito tempo, dê a ele um endereço novo a cada versão, como `/worker.js?v=2`.

## A própria biblioteca de um CDN

O import map de [examples/html](../../examples/html) pode apontar para outro servidor.
Os navegadores recusam um worker de outro endereço, então a biblioteca inicia o worker por um endereço `blob:`.
O outro servidor precisa enviar `Access-Control-Allow-Origin` para o código, o worker e os dados.

## Content-Security-Policy

Se o seu site envia esse cabeçalho, ele precisa permitir o worker e os dados:

| Onde estão os arquivos | `worker-src` | `connect-src` |
| --- | --- | --- |
| No seu próprio site | `'self'` | `'self'` |
| Em outro servidor | `blob:` e esse servidor | esse servidor |

`script-src` também precisa desse servidor quando o código vem dele.
