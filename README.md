# Gente 3D

Procedural 3D humans for three.js: configurable height, age and body composition, realistic movement, and generated faces.
The shape of the body is learned from real people (MHR, Apache 2.0), and so is how it walks, runs, sets off and stops (sources in `docs/SOURCES.md`); skin, clothes and all other movement come from the code in this repository.

- `docs/contract.md`: how the body and the face fit together, and what may be used.
- `docs/plano.md`: the plan, in Portuguese.
- `docs/body-base.md`: the learned body, how its data is made and what it cannot do.
- `docs/SOURCES.md`: every published number the code relies on.

## Run

```sh
npm install
npm run dev       # the page, also on the local network for a phone
npm run check     # types and tests, no browser
npm run preview -- --seed 3 --mode edges   # clay sheets in out/, from Node
npm run shots -- --query "s=3&t=0"          # the real page at phone size
```

Page query: `?gl=1` forces WebGL 2, `?t=1.5` freezes the clock, `?view=` picks a tab, `?pose=squat` holds a pose, `?measure=1` shows milliseconds.
