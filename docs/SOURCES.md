# Sources of the numbers in the code

One row per source. Each session adds its own rows.

| What it feeds | Source | Licence / status | Where |
| --- | --- | --- | --- |
| Adult body sizes and their regressions on stature and weight | ANSUR II, U.S. Army Natick 2012, NATICK/TR-15/007, public CSVs from openlab.psu.edu/ansur2 | US Government; the report states "Approved for public release; distribution is unlimited" | `src/person/anthropometry.ts` |
| Median stature by age, 4 to 19 | CDC growth charts 2000, statage.csv, cdc.gov/growthcharts | US Government work, public domain | `src/person/growth.ts` |
| Fat and fat-free densities (900.7 and 1100 kg/m3) | Siri 1961, two-compartment model | published constants | `src/person/measure.ts` |
| Joint angles of walking, mean and spread of 42 adults at 0.88, 1.26 and 1.58 m/s | Fukuchi, Fukuchi and Duarte, PeerJ 6:e4640 (2018); data set doi 10.6084/m9.figshare.5722711 | CC BY 4.0 (data set and article) | `src/motion/gaitData.ts` |
| Segment masses as shares of body mass | de Leva 1996, J. Biomech. 29:1223 | published values | `src/motion/solver.ts` |
| Face distances, means and spreads of young adults | Menezes et al., Ribeirao Preto, stereophotogrammetry, 30 men and 30 women of 18-30 | https://www.scielo.br/j/rounesp/a/yjRhH3XwLjpZsvBh6v7Fgbp/?lang=en | CC BY 4.0 | `src/head/shape.ts`, `src/head/head.test.ts` |
| Head and ear sizes, correlations with breadth, weight and age | ANSUR II public release (US Army) | https://www.openlab.psu.edu/ansur2/ | Public release | `src/head/shape.ts` |
| Face changes from 20-40 to 41-65 (eye opening, nose, mouth, lips, philtrum) | Study of 84 Brazilian women (summarised in research notes, not re-read) | https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11552454/ | CC BY 4.0 | `src/head/shape.ts` |
| Skin absorbance by wavelength, melanin and blood axes, colour ranges | International Skin Spectra Archive, 9,195 face and neck spectra | https://doi.org/10.6084/m9.figshare.28228571 | CC BY 4.0 | `src/skin/tone`, `src/skin/fit_issa.py` |
| Colour matching functions and daylight | CIE 1931 2 degree observer, illuminant D65 | https://cie.co.at | Standard tables | `src/skin/tone/spectra.ts` |
| Subdivision surfaces | Catmull and Clark, 1978 | https://doi.org/10.1016/0010-4485(78)90110-0 | Method | `src/head/subdivide.ts` |

## Assumptions of our own, not measurements

- The fat share that comes with a given body mass index in the ANSUR sample (30 % at 25.6 for women, 21 % at 27.7 for men, 1.2 points per unit). ANSUR II does not measure fat.
- How much each girth moves when fat or muscle departs from that usual share.
- How age and body mass shorten the step, widen the base and lengthen the stance in `src/motion/walk.ts`: the direction follows the literature, the size of each factor is our own.
- Arm swing size, pelvis drop, turn and sway, and the counter-turn of the rib cage in `src/motion/walk.ts`: chosen by eye and by typical textbook values, not fitted to a data set.
- Guessed, with no source behind the numbers: eye height and tilt, lid crease, brow height and ridge, forehead slope, cheekbones, cheek fullness, nose bridge, hump and tip angle, lip protrusion, mouth corner lift, depth of the cupid bow, depth of the eyes, width of the nose tip, chin width, the four poles of the Brazilian mix, the correlation loadings beyond head and face breadth, and the colour offsets of lids and lips.
