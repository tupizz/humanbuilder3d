# humanbuilder3d

![Three people in front of their names: Lila smiles and looks around, Oscar grows taller and heavier, Iris walks](docs/film.webp)

A character builder for three.js: create 3D people in the browser and reuse them in your own scene.
Each one has a height, weight, age, face, skin and hair that you choose. They walk, wave, carry things, look around, blink and smile.

**[See it](https://humanbuilder3d.vercel.app)** · **[Create a character](https://humanbuilder3d.vercel.app/demo)** · **[Documentation](https://humanbuilder3d.vercel.app/docs)**

## Start

The package comes to npm with version 0.1.0.
Until then, build it with Node.js 22.18 or later. In the folder of your project:

```sh
git clone --depth 1 https://github.com/tupizz/humanbuilder3d ../humanbuilder3d
npm ci --prefix ../humanbuilder3d
npm run library --prefix ../humanbuilder3d
npm config set install-links=true --location=project
npm install three@0.188 ../humanbuilder3d/dist-lib
```

In a page with a `<canvas>` that has a height:

```js
import { createStudio, People } from 'humanbuilder3d/three'

const studio = await createStudio(document.querySelector('canvas'))
const people = await People.create({ renderer: studio.renderer, camera: studio.camera })
studio.scene.add(people.object)
studio.onFrame((ms) => people.update(ms))
const ana = await people.add({ seed: 980, sex: 'female', age: 35, hair: { style: 'afro' } })
```

Then `ana.do('walk', { to: [0.6, 0, 0.6] })`, `ana.feel('smile')` or `people.change(ana, { height: 1.8 })`.
[Start in five minutes](docs/guide/start.md) builds the whole project from an empty folder, also [in Portuguese](docs/guide/pt/start.md).

## The cast

![Lila, Oscar, Iris, Dario, Alma, Hugo, Clara and Nilo, each in front of their own name and color](docs/people.jpg)

Eight characters come with the library, each in [a small file](docs/character.md) with a name, clothes, a mood and something to do:

```js
import { cast } from 'humanbuilder3d/cast'

const { character } = cast.find(({ id }) => id === 'lila')
const lila = await people.add({ ...character, move: undefined })
```

Her file also says that she runs, and `move: undefined` keeps her where she stands.

## Use it

| To | Read |
| --- | --- |
| Install it with Vite, React Three Fiber, Next.js or no build tool | [Install](docs/install.md), also [in Portuguese](docs/pt/install.md), and [six small projects](examples/README.md) |
| Say who somebody is | [Create people](docs/guide/people.md), [Face, skin, hair and clothes](docs/guide/face.md), [every option](docs/parameters.md) |
| Save a character, or send it as a link | [Characters](docs/character.md) |
| Put the character builder on your own page | [Character builder](docs/builder.md) |
| Use a character in Blender, Godot, Unity or Unreal | [Export to other engines](docs/export.md) |
| Let a coding agent make characters | [Create a character with a local agent](docs/agents.md) |
| Bring them to life | [Movement](docs/guide/movement.md), [Life and gaze](docs/guide/life.md) |
| Put them in your scene | [Light and shadow](docs/guide/light.md), [Several people and distance](docs/guide/many.md), [If your project uses WebGLRenderer](docs/webgl-renderer.md) |
| Look something up | [API](docs/api.md), [When something goes wrong](docs/troubleshooting.md), [Serve the files from another address](docs/serving-files.md) |

## License

Free to use, also in products you sell: put this line and the package's `LICENSE` and `THIRD_PARTY_NOTICES.txt` where people can find them.

> People made with humanbuilder3d (MIT). Body shapes: MHR by Meta. Head shapes: GNM Head by Google. Both Apache 2.0.

<details>
<summary>Limits, sources and what each file allows</summary>

### Limits

Today it makes adults from 18 to 90. Children are planned, and no phone has been measured yet.
It needs a `WebGPURenderer`, which also runs in browsers that only have WebGL 2.
A [crowd](docs/guide/many.md#a-crowd) of simpler people who stand and walk is drawn in two calls. The package does not bring these people, and the guide shows how to make their file once, in a copy of the repository.

Before 1.0 a new minor version may rename or change functions, and the release notes say so.
A file or a link of a character that any released version wrote opens in every later one, as the same person.
Stairs and [13 of the haircuts](docs/parameters.md#hair-styles) are experimental.

three.js gives each light a shadow map of 512 pixels, and at that size the shadow of the chin on the neck comes out shorter than it should.
For a sharper one, raise `light.shadow.mapSize`, as [examples/own-lights](examples/own-lights) does.

### Sources

The shape of the body is learned from [MHR](docs/licences/mhr.txt) (Meta) and the shape of the head from [GNM Head](docs/licences/gnm-head.txt) (Google), both under Apache 2.0. No generated person copies a real one.
Every published number the code relies on is in [Sources](docs/SOURCES.md).

### What each file allows

Our code is under the [MIT License](LICENSE). Each data file keeps the license of its source, listed in [THIRD_PARTY.md](THIRD_PARTY.md).

Some movement comes from the CMU motion capture database. You may use it in a product you sell, but you may not sell the data itself, even converted, so those files are not open source in the strict sense.

</details>

<details>
<summary>Work on the library</summary>

```sh
npm install
npm run dev       # the site, in English, with a button for Portuguese
npm run check     # types and tests
```

- [Contributing](CONTRIBUTING.md)

</details>
