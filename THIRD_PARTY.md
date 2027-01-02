# What comes from other people

**MIT covers our own code, documents and pictures. It does not cover the data: each data file keeps the license of its source.**

This matters most for the files made from the CMU recordings.
You may use them for free, change them, pass them on and put them in a product you sell.
You may not sell the data itself, not even converted to another format.
So those files are not open source in the strict sense, and MIT, which lets people sell copies, does not apply to them.

All the files below may be used in a paid product.
"Later" marks files that are not part of the package yet.

| File | In the installed package | Made from | What we changed | Terms | Full text |
| --- | --- | --- | --- | --- | --- |
| `src/body/data/person-2.bin`, `src/body/data/folds-2.bin`, `src/body/data/MANIFEST.json`, `src/person/bodyTable.ts` | `dist/data/person-2.bin`, `dist/data/folds-2.bin`, part of `dist/worker.js` and `dist/three.js` | [MHR 1.2.2](https://github.com/facebookresearch/MHR), Meta | Fewer shapes and points, a new resting pose, forms of our own added, numbers rounded | Apache 2.0 | `mhr.txt` |
| `src/head/data/head-2.bin`, `tools/gnm/looks.json` | `dist/data/head-2.bin`, part of `dist/worker.js` | [GNM Head 4.0](https://github.com/google/GNM), Google; tongue by [Salvador Medina](https://github.com/salmedina/SpeechDrivenTongueAnimation) | Fewer shapes and points, tables of our own for sex, body mass and age, numbers rounded | Apache 2.0; tongue MIT | `gnm-head.txt` |
| `src/person/data/neck-1.bin` | `dist/data/neck-1.bin` | both of them | The neck of one joined to the head of the other | Apache 2.0 | `mhr.txt`, `gnm-head.txt` |
| `src/levels/data/levels-1.bin` | `dist/data/levels-1.bin` | both of them | Which points of the body, the head and our clothes stay when a person is drawn from further away | Apache 2.0 | `mhr.txt`, `gnm-head.txt` |
| `src/clothes/maps.ts` | `dist/shared-*.js` loaded by `dist/three.js` | MHR 1.2.2 (Meta) | Which points of long sleeves, shorts and socks stay at each distance | Apache 2.0 | `mhr.txt` |
| `src/clothes/front.i16.gz` | not in it, used by the waist test | MHR 1.2.2 (Meta) and CMU motion capture via `acts.json` | We cut a T-shirt and trousers from the body mesh and saved the front vertex positions in four poses to the nearest 0.1 mm | Apache 2.0 for the mesh, CMU for the motion (no resale as data) | `mhr.txt`, `LICENSE-CMU.txt` |
| `src/skin/tone/colour.ts`, `tools/skin/issa.ts` | part of `dist/worker.js` | [International Skin Spectra Archive](https://doi.org/10.6084/m9.figshare.28228571): Yan Lu, Kaida Xiao, Michael Pointer, Ruili He, Sicong Zhou, Ahmed Nasseraldin, Suchitra Sueeprasan, Cheng Gao, Changjun Li, Ali Sohaib, Yuanyuan He, Yoko Mizokomi, Mengmeng Wang, Esther Perales Romero, Faraedon Zardawi, Lesley Gill, Ningfang Liao and Sophie Wuerger | We reduced 9,195 spectra to a mean and two axes, melanin and blood, and turned those into two short curves of color | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | `data.txt`, `cc-by-4.0.txt` |
| `src/motion/gaitData.ts` | part of `dist/three.js` | [Walking of 42 adults, 2018](https://doi.org/10.6084/m9.figshare.5722711): Claudiane Fukuchi, Reginaldo Fukuchi and Marcos Duarte | We averaged the joint angles over the people at three speeds and rounded them to whole degrees | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | `data.txt`, `cc-by-4.0.txt` |
| `src/motion/studies.ts`, running | part of `dist/three.js` | [Running, 2017](https://doi.org/10.6084/m9.figshare.4543435): Reginaldo Fukuchi, Claudiane Fukuchi and Marcos Duarte | We averaged joint angles, times and the rise of the body over the people at two speeds, and rounded them | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | `data.txt`, `cc-by-4.0.txt` |
| `src/motion/real/load.ts`, `src/motion/real/handed.ts` | part of `dist/three.js` | [Walking with a load, ten people](https://doi.org/10.5281/zenodo.3941377): Maja Goršič, Boyi Dai and Domen Novak | We averaged over the people how a box in front and a weight in one hand change their steps, arms and trunk, and rounded that | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | `data.txt`, `cc-by-4.0.txt` |
| `src/motion/studies.ts`, stairs and walking by age | part of `dist/three.js` | Reznick and others 2021; Lencioni and others 2019 | Means over the people, rounded | CC0, credit only | `data.txt` |
| `src/motion/real/data/run.json`, `src/motion/real/data/steps.json`, `src/motion/real/data/acts.json`, `tools/base-movimento/data/band-run.json` | `dist/data/run.json`, `dist/data/steps.json`, `dist/data/acts.json` | [CMU Graphics Lab Motion Capture Database](http://mocap.cs.cmu.edu) | Recordings reduced to curves and short pieces for our own skeleton | CMU: free, not to be sold as data | `LICENSE-CMU.txt` |
| `src/motion/real/data/wave.json` | `dist/data/wave.json` | [Microsoft Rocketbox animations](https://github.com/microsoft/Microsoft-Rocketbox/tree/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations), Copyright (c) 2020 Microsoft | Two greetings reduced to upper body angles and wrist heights. Capture unconfirmed. | MIT | `LICENSE-Rocketbox.txt` |
| `src/motion/real/data/talk.json` | `dist/data/talk.json` | [Microsoft Rocketbox animations](https://github.com/microsoft/Microsoft-Rocketbox/tree/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations), Copyright (c) 2020 Microsoft | Speech and listening excerpts reduced to upper body angles and wrist heights. Capture unconfirmed. | MIT | `LICENSE-Rocketbox.txt` |
| `src/motion/real/data/point.json` | `dist/data/point.json` | [Pointing of 23 people, 2025](https://doi.org/10.15125/BATH-01594): James Whiffing, Tobias Langlotz, Christof Lutteroth, Adwait Sharma and Christopher Clarke | We measured timing, hand travel and angles in 123 reaches by 23 people, summarised each person before taking group percentiles and fitted chest turn to target azimuth | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | `LICENSE-Bath.txt`, `cc-by-4.0.txt` |
| `src/motion/real/data/gait.json`, `src/motion/real/data/stairs.json`, `tools/base-movimento/data/band-walk.json` | `dist/data/gait.json`, `dist/data/stairs.json` | Van Criekinge and others 2023; Lencioni and others 2019 | Recordings reduced to curves | CC0, credit only | `data.txt` |
| `src/life/waits.json` | later | [StayStill](https://zenodo.org/records/18741736): Eneko Atxa Landa, Elena Lazkano, Igor Rodriguez Rodriguez and Taras Kucherenko | Cut into 44 short pieces of people waiting, with fewer joints and samples | MIT | `LICENSE-staystill.txt` |
| `src/life/data/fits-1.bin` | later | [MHR 1.2.2](https://github.com/facebookresearch/MHR), Meta | Numbers worked out by `tools/life-fits.ts` on three bodies of ours: where their hands rest | Apache 2.0 | `mhr.txt` |
| `tools/skin/cie.ts` | not in it | CIE 1931 observer and illuminant D65 | Every tenth nanometer from 400 to 700, rounded | CC BY-SA 4.0, this file alone | in the file |
| `site/home/letters.json` | not in it, but in the public page | [Anton](https://github.com/googlefonts/AntonFont), Vernon Adams and The Anton Project Authors | Only the outlines of capitals and numbers, rounded, with the kerning between them, for the large words of the start | OFL 1.1 | `anton.txt` |
| `site/home/text.woff2` | not in it, but in the public page | [Bricolage Grotesque](https://github.com/ateliertriay/bricolage), The Bricolage Grotesque Project Authors | One weight, with only the letters that the start needs, for its buttons and labels | OFL 1.1 | `bricolage-grotesque.txt` |
| three.js | not in it, but in the public page | [three.js](https://github.com/mrdoob/three.js) | Nothing | MIT | `three.txt` |

These data files are our own work and are under MIT: `src/motion/golden.json`, `tools/test-times.json`, `src/head/sculpt.ts`, `src/viewer/shell/share.jpg`, `src/character/samples/character-1.json`, `src/character/samples/character-2.json`, `src/character/samples/drawn-1.json`, `src/character/samples/drawn-2.json`, `src/character/cast/alma.json`, `src/character/cast/clara.json`, `src/character/cast/dario.json`, `src/character/cast/hugo.json`, `src/character/cast/iris.json`, `src/character/cast/lila.json`, `src/character/cast/nilo.json`, `src/character/cast/oscar.json`.

The full texts are in `docs/licences` or beside the data, and in the folder `licenses` of the package.
`THIRD_PARTY_NOTICES.txt` in the package and `licenses.html` on the page hold all of them in one file.
A test, `tools/library/notices.test.ts`, builds both, looks for every text, and fails if a data file is missing here.

## If you publish something made with humanbuilder3d

Put `THIRD_PARTY_NOTICES.txt` and `LICENSE` where people can find them, for example behind a link called "Licenses".
A bundler does not do this for you.

three.js is not part of the package. It has its own MIT license, which your product needs as well.

The sources of single numbers are in `docs/SOURCES.md`.
