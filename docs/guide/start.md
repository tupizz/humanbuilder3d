# Start in five minutes

You begin with an empty folder and end with a person in the browser who stands, walks and then changes.
You need [Node.js](https://nodejs.org) 22.18 or later and a browser with WebGPU or WebGL 2.
The library was tried in Chrome on a Mac, and nothing has been measured on a phone yet.

## Make the project

Run these commands in a terminal:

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

The package comes to npm with version 0.1.0.
Until then, these commands put the repository beside `people` and build the package there.

Now make four files in the folder `people`.
The first is the page, `index.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>People</title>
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

The canvas needs a height, or nothing shows.

`vite.config.js` lets the code wait for the library at the top of a file:

```js
export default { build: { target: 'es2022' } }
```

`tsconfig.json` tells TypeScript that this code runs in a browser:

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

## Somebody stands

The fourth file is `main.ts`:

```ts
import { createStudio, People } from 'humanbuilder3d/three'

const studio = await createStudio(document.querySelector('canvas')!)
const people = await People.create({ renderer: studio.renderer, camera: studio.camera })
studio.scene.add(people.object)
studio.onFrame((ms) => people.update(ms))

const ana = await people.add({ seed: 7, sex: 'female', height: 1.68, weight: 64 })
```

Start the server and open the address that it prints:

```sh
npx vite
```

After a moment a woman stands in a lit studio.
She breathes, blinks and looks around, and you can turn the camera with the mouse.

- `createStudio` brings the renderer, the camera, the floor and the light.
- `People.create` loads about 6 MB of data and starts the workers that make people.
- `people.update` moves everybody, once for each picture.
- `people.add` makes one person. What you leave out, such as the face, is drawn from the `seed`.

## She walks

Add this line at the end of `main.ts`:

```ts
await ana.do('walk', { to: [0.6, 0, 0.6] }).done
```

Places are `[x, y, z]` in meters, and the floor is at `y = 0`.
`done` resolves when she has stopped, a few steps from where she began.

## She changes

Add one more line:

```ts
await people.change(ana, { weight: 80, hair: { style: 'bob' } }, { shirt: '#7a2e2e' })
```

The new body is made in the worker, and until it is ready you see the old one.
What you do not name stays as it was: her height, her face and the place where she stands.

## The whole file

`main.ts` now reads:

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

To check the types and build the page for a server, run:

```sh
npx tsc
npx vite build
```

The page is then in the folder `dist`.
Vite warns that some chunks are larger than 500 kB. That is three.js and the library, and nothing is wrong.

## Where to go next

- [Create people](people.md): body, seed, and how to save somebody.
- [Movement](movement.md): walking, turning and stopping.
- [Install](../install.md): your own scene, React Three Fiber, Next.js, or no build tool.
- [When something goes wrong](../troubleshooting.md), if you see nothing or an error.
