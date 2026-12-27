# Gente 3D

Procedural 3D humans for three.js: configurable height, age and body composition, realistic movement, and generated faces.
Every body, face, skin and movement is produced by the code in this repository.

- `docs/contract.md`: how the body and the face fit together, and what may be used.
- `docs/plano.md`: the plan, in Portuguese.
- `docs/SOURCES.md`: every published number the code relies on.

## Run

```sh
npm install
npm run dev       # the page, also on the local network for a phone
npm run check     # types and tests, no browser
npm run preview -- --seed 3 --mode edges   # clay sheets in out/, from Node
npm run shots -- --query "s=3&t=0"          # the real page at phone size
```

Page query: `?gl=1` forces WebGL 2, `?t=1.5` freezes the clock, `?view=` picks a tab.
