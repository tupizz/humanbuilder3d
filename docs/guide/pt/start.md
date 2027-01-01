# Comece em cinco minutos

Você parte de uma pasta vazia e termina com uma pessoa no navegador que fica em pé, anda e depois muda.
Você precisa do [Node.js](https://nodejs.org) 22.18 ou mais novo e de um navegador com WebGPU ou WebGL 2.
A biblioteca foi testada no Chrome em um Mac, e ainda não medimos nada em celular.

## Crie o projeto

Rode estes comandos no terminal:

```sh
mkdir people
cd people
npm init -y
npm pkg set type=module
git clone --depth 1 https://github.com/tupizz/humanbuilder3d ../humanbuilder3d
npm ci --prefix ../humanbuilder3d
npm run library --prefix ../humanbuilder3d
npm config set install-links=true --location=project
npm install three@0.188 ../humanbuilder3d/dist-lib
npm install -D vite typescript @types/three@0.188
```

O pacote chega ao npm com a versão 0.1.0.
Até lá, estes comandos põem o repositório ao lado de `people` e montam o pacote ali.

Agora crie quatro arquivos na pasta `people`.
O primeiro é a página, `index.html`:

```html
<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Pessoas</title>
    <style>
      body { margin: 0; }
      canvas { display: block; width: 100%; height: 100vh; }
    </style>
  </head>
  <body>
    <canvas></canvas>
    <script type="module" src="/main.ts"></script>
  </body>
</html>
```

O canvas precisa ter altura, senão nada aparece.

O `vite.config.js` permite que o código espere pela biblioteca no topo do arquivo:

```js
export default { build: { target: 'es2022' } }
```

O `tsconfig.json` avisa ao TypeScript que esse código roda no navegador:

```json
{
  "compilerOptions": {
    "target": "ES2023",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "types": [],
    "strict": true,
    "noEmit": true
  },
  "include": ["*.ts"]
}
```

## Uma pessoa em pé

O quarto arquivo é o `main.ts`:

```ts
import { createStudio, People } from 'humanbuilder3d/three'

const studio = await createStudio(document.querySelector('canvas')!)
const people = await People.create({ renderer: studio.renderer, camera: studio.camera })
studio.scene.add(people.object)
studio.onFrame((ms) => people.update(ms))

const ana = await people.add({ seed: 7, sex: 'female', height: 1.68, weight: 64 })
```

Inicie o servidor e abra o endereço que ele mostrar:

```sh
npx vite
```

Depois de um instante, aparece uma mulher em pé em um estúdio iluminado.
Ela respira, pisca e olha em volta, e você gira a câmera com o mouse.

- `createStudio` traz o renderer, a câmera, o chão e a luz.
- `People.create` carrega cerca de 6 MB de dados e inicia os workers que criam as pessoas.
- `people.update` movimenta todo mundo, uma vez por quadro.
- `people.add` cria uma pessoa. O que você não informa, como o rosto, é sorteado a partir da `seed`.

## Ela anda

Acrescente esta linha no fim do `main.ts`:

```ts
await ana.do('walk', { to: [0.6, 0, 0.6] }).done
```

As posições são `[x, y, z]` em metros, e o chão fica em `y = 0`.
O `done` resolve quando ela para, a poucos passos de onde começou.

## Ela muda

Acrescente mais uma linha:

```ts
await people.change(ana, { weight: 80, hair: { style: 'bob' } }, { shirt: '#7a2e2e' })
```

O corpo novo é feito no worker e, até ele ficar pronto, você continua vendo o antigo.
O que você não menciona fica como estava: a altura, o rosto e o lugar onde ela está.

## O arquivo inteiro

Agora o `main.ts` está assim:

```ts
import { createStudio, People } from 'humanbuilder3d/three'

const studio = await createStudio(document.querySelector('canvas')!)
const people = await People.create({ renderer: studio.renderer, camera: studio.camera })
studio.scene.add(people.object)
studio.onFrame((ms) => people.update(ms))

const ana = await people.add({ seed: 7, sex: 'female', height: 1.68, weight: 64 })
await ana.do('walk', { to: [0.6, 0, 0.6] }).done
await people.change(ana, { weight: 80, hair: { style: 'bob' } }, { shirt: '#7a2e2e' })
```

Para conferir os tipos e gerar a página que vai para o servidor, rode:

```sh
npx tsc
npx vite build
```

A página fica na pasta `dist`.
O Vite avisa que alguns chunks passam de 500 kB. São o three.js e a biblioteca, e não há nada de errado.

## Próximos passos

- [Criar pessoas](people.md): corpo, seed e como salvar alguém.
- [Movimento](movement.md): andar, virar e parar.
- [Instalação](../../pt/install.md): sua própria cena, React Three Fiber, Next.js ou nenhuma ferramenta de build.
- [Quando algo dá errado](../../pt/troubleshooting.md), se nada aparecer ou se der erro.
