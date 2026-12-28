# What comes from other people

Our own code, documents and pictures are under the MIT License, in `LICENSE`.
The files below were made from other people's work and keep their terms.
All of them may be used in a paid product.

| File | In the installed package | Made from | Terms | Full text |
| --- | --- | --- | --- | --- |
| `src/body/data/person-2.bin`, `src/body/data/folds-2.bin`, `src/person/bodyTable.ts` | `dist/data/person-2.bin`, `dist/data/folds-2.bin`, part of `dist/worker.js` and `dist/three.js` | [MHR 1.2.2](https://github.com/facebookresearch/MHR), Meta | Apache 2.0, changed | `mhr.txt` |
| `src/head/data/head-1.bin`, `tools/gnm/looks.json` | `dist/data/head-1.bin`, part of `dist/worker.js` | [GNM Head 4.0](https://github.com/google/GNM), Google; tongue by [Salvador Medina](https://github.com/salmedina/SpeechDrivenTongueAnimation) | Apache 2.0, changed; tongue MIT | `gnm-head.txt` |
| `src/person/data/neck-1.bin` | `dist/data/neck-1.bin` | both of them | Apache 2.0, changed | `mhr.txt`, `gnm-head.txt` |
| `src/life/waits.json` | part of the code, once waiting is part of the library | [StayStill](https://zenodo.org/records/18741736), Eneko Atxa Landa, Elena Lazkano, Igor Rodriguez Rodriguez and Taras Kucherenko: 113 short pieces of people waiting | MIT, changed | `LICENSE-staystill.txt` |
| `src/skin/tone/colour.ts` | part of `dist/worker.js` | [International Skin Spectra Archive](https://doi.org/10.6084/m9.figshare.28228571), Lu and others | CC BY 4.0, changed | `data.txt`, `cc-by-4.0.txt` |
| `src/motion/gaitData.ts`, `src/motion/studies.ts` | part of `dist/three.js` | Fukuchi and others [2017](https://doi.org/10.6084/m9.figshare.4543435) and [2018](https://doi.org/10.6084/m9.figshare.5722711) | CC BY 4.0, changed | `data.txt`, `cc-by-4.0.txt` |
| the same two files | part of `dist/three.js` | Reznick and others 2021, Lencioni and others 2019 | CC0, credit only | `data.txt` |
| `tools/skin/cie.ts` | not in it | CIE 1931 observer and illuminant D65 | CC BY-SA 4.0, this file alone | in the file |
| three.js | not in it, but in the public page | [three.js](https://github.com/mrdoob/three.js) | MIT | `three.txt` |

The full texts are in `docs/licences` or beside the data, and in the folder `licences` of the package.
`THIRD_PARTY_NOTICES.txt` in the package and `licences.txt` on the page hold all of them in one file.
A test, `tools/library/notices.test.ts`, builds both and looks for every one of them.

## If you publish something made with humanbuilder3d

Put `THIRD_PARTY_NOTICES.txt` and `LICENSE` where people can find them, for example behind a link called "Licences".
A bundler does not do this for you.

three.js is not part of the package. It has its own MIT licence, which your product needs as well.

The sources of single numbers are in `docs/SOURCES.md`.
