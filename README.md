# humanbuilder3d

A TypeScript library that makes 3D people for three.js, in the browser.
You give it a seed, and optionally height, weight, age, sex, face and hair. It gives back a whole person who stands, walks, looks around and blinks.

![Four people made by the library, their faces above and their whole bodies below](docs/people.jpg)

The page in this repository is the showcase. It opens in English, with a button for Portuguese.

```sh
npm install
npm run dev       # the page
npm run check     # types and tests
```

Today it makes adults from 18 to 90. Children are planned, and no phone has been measured yet.
A [crowd](docs/guide/many.md#a-crowd) of simpler people who stand and walk is drawn in two calls.

three.js gives each light a shadow map of 512 pixels, and at that size the shadow of the chin on the neck comes out shorter than it should.
For a sharper one, raise `light.shadow.mapSize`, as [examples/own-lights](examples/own-lights) does.

## Documentation

- [Start in five minutes](docs/guide/start.md), also [in Portuguese](docs/guide/pt/start.md)
- [Install](docs/install.md), also [in Portuguese](docs/pt/install.md)
- [Create people](docs/guide/people.md)
- [Face, skin, hair and clothes](docs/guide/face.md)
- [Movement](docs/guide/movement.md)
- [Life and gaze](docs/guide/life.md)
- [Light and shadow](docs/guide/light.md)
- [Several people and distance](docs/guide/many.md)
- [API](docs/api.md)
- [Options of a person](docs/parameters.md)
- [Serve the files from another address](docs/serving-files.md)
- [If your project uses WebGLRenderer](docs/webgl-renderer.md)
- [When something goes wrong](docs/troubleshooting.md)
- [Examples](examples/README.md)

For those who work on the library:

- [Contributing](CONTRIBUTING.md)
- [The plan](docs/plano.md)
- [The contract](docs/contract.md): how the parts fit together, and what may be used
- [Sources](docs/SOURCES.md): every published number the code relies on

The shape of the body is learned from [MHR](docs/licences/mhr.txt) (Meta) and the shape of the head from [GNM Head](docs/licences/gnm-head.txt) (Google), both under Apache 2.0. No generated person copies a real one.

## License

Our code is under the [MIT License](LICENSE). Each data file keeps the license of its source, listed in [THIRD_PARTY.md](THIRD_PARTY.md).

Some movement comes from the CMU motion capture database. You may use it in a product you sell, but you may not sell the data itself, even converted, so those files are not open source in the strict sense.
