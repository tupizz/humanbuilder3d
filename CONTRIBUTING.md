# Contributing

Bug reports, questions and pull requests are welcome.

## Report a bug

Open an issue and say what you did, what you saw and what you expected.
A person is made from a few numbers, so the options you passed are the most useful thing in a report.
A picture helps too.

## Change the code

You need Node.js 26.

```sh
npm install
npm run dev
```

`npm run dev` opens the page of the library, which is a good place to see what a change does.

Before you open a pull request, run the checks:

```sh
npm run check
```

They compile the code, run the tests, build the package and compile every piece of code in the documentation.

To see the package as somebody else would install it:

```sh
npm run library
sh tools/library/try/setup.sh ../humanbuilder3d-projects
```

The second command types what the README, the guide and the examples tell people to type, in a folder outside the repository, and installs the package in some more projects there.
For that it clones your last commit, so commit first.

Then run every piece of code in the documentation, on a computer with a graphics card:

```sh
REPO=$PWD node ../humanbuilder3d-projects/drive/drive.mjs snippets
```

GitHub compiles all of them but runs only these five, because its machines have no graphics card.
Without one, the others took about two minutes or more on a busy Mac, or were not timed:

- `docs/api.md`: `createPerson`
- `docs/install.md`: the first page and the React scene
- `docs/troubleshooting.md`: the shadow of your own sun
- `docs/webgl-renderer.md`: the renderer

If you change any of the others, run them yourself. The list is in `tools/library/try/pages.ts`.

While the start page and the demo load, they show a drawing of their first person.
When you change how people look, compare it with the living one:

```sh
npm run build
node site/fits.ts wait
```

It says which command draws it again if the two are no longer the same.
GitHub runs it too, on one phone screen with WebGL 2.

## Where things are

- `src/three` is the public part that draws, and `src/index.ts` the part that does not.
- `src/person`, `src/body`, `src/head`, `src/hair` and `src/motion` make people and move them. They never import three.js.
- `src/render` holds the materials and the light.
- `src/viewer` is what the demo shows.
- `site` is the website: start page, documentation, examples and the page around the demo.
- `docs/api.md` and `docs/parameters.md` are written from the code by `node tools/library/reference.ts`.

[docs/contract.md](docs/contract.md) says how the parts fit together, and [docs/releasing.md](docs/releasing.md) how a version gets to npm.

## What cannot go in

- Data or code under a license that forbids commercial use.
- Models, textures or movement made by a generative AI service.
- Anything that shows a real person who can be recognized.

If your change brings data from somebody else, add its row to [THIRD_PARTY.md](THIRD_PARTY.md). A test fails without it.

## Pull requests

- Keep each one to a single change.
- Name commits as [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) does, such as `fix(hair): keep the parting straight`.
- If the change can be seen, show a picture from before and one from after.

What you contribute is under the [MIT License](LICENSE) of the project.
