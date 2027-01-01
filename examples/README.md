# Examples

Each folder is a small project of its own. This starts the first one, with Node.js 22.18 or later:

```sh
git clone --depth 1 https://github.com/tupizz/humanbuilder3d
cd humanbuilder3d
npm ci
npm run library
cd examples/vite
npm install
npm run dev
```

| Folder | What it shows |
| --- | --- |
| [vite](vite) | The shortest way: `createStudio` brings the renderer, the camera, the floor and the light |
| [builder](builder) | A character editor that opens shared links. For React, open `/builder.html` in [react-three-fiber](react-three-fiber). |
| [own-lights](own-lights) | Your own renderer, camera and lights, with shadows that suit people |
| [react-three-fiber](react-three-fiber) | A component that adds people to a `<Canvas>` |
| [next](next) | A client component in Next.js |
| [html](html) | One HTML file and no build tool. Start it with `npm start` |

They use the package that `npm run library` builds in the repository. It comes to npm with version 0.1.0.
