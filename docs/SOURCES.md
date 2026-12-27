# Sources of the numbers in the code

One row per source. Each session adds its own rows.

| What it feeds | Source | Licence / status | Where |
| --- | --- | --- | --- |
| Adult body sizes and their regressions on stature and weight | ANSUR II, U.S. Army Natick 2012, NATICK/TR-15/007, public CSVs from openlab.psu.edu/ansur2 | US Government; the report states "Approved for public release; distribution is unlimited" | `src/person/anthropometry.ts` |
| Median stature by age, 4 to 19 | CDC growth charts 2000, statage.csv, cdc.gov/growthcharts | US Government work, public domain | `src/person/growth.ts` |
| Fat and fat-free densities (900.7 and 1100 kg/m3) | Siri 1961, two-compartment model | published constants | `src/person/measure.ts` |
| Joint angles of walking, mean and spread of 42 adults at 0.88, 1.26 and 1.58 m/s | Fukuchi, Fukuchi and Duarte, PeerJ 6:e4640 (2018); data set doi 10.6084/m9.figshare.5722711 | CC BY 4.0 (data set and article) | `src/motion/gaitData.ts` |
| Joint angles of running at 2.5 and 3.5 m/s, contact time, step period, rise of the body | Fukuchi, Fukuchi and Duarte, PeerJ 5:e3298 (2017); data set figshare 4543435 | Article CC BY 4.0; the figshare record states no licence; used as numbers only | `src/motion/studies.ts` |
| Joint angles on stairs, risers 12, 14.6 and 16.2 cm | Reznick et al. 2021 (PMC8553836); data figshare 10.6084/m9.figshare.c.5175254 | Article CC BY 4.0, data CC0 | `src/motion/studies.ts` |
| Walking speeds, stride, width, rise of the body by age; stair cadence | Schreiber and Moissenet 2019 (PMC6897988); data figshare c.4494755 | Article CC BY 4.0, data CC0 | `src/motion/studies.ts`, `src/motion/mover.ts` |
| Arm swing by age | Mirelman et al. 2015 (PMC4549059) | CC BY | `src/motion/traits.ts` |
| Pelvis and trunk ranges, speed and stride by age and sex | PMC10828227, doi 10.1007/s11357-023-01028-5 | Licence not confirmed; numbers only | `src/motion/traits.ts` |
| Stance share and width in old adults | Hollman et al. 2011 (PMC3104090) | Author manuscript, no open licence; numbers only | `src/motion/traits.ts` |
| Walking with obesity: speed, stride, stance, joint ranges | PMC8434679 | CC BY | `src/motion/traits.ts` |
| Angle from the seventh vertebra to the ear: 48.8 degrees, 50.1 in women and 47.5 in men, 1.6 less for each decade; 122 adults seated against a backrest, eyes on the horizon | Applied Sciences 2024, 14, 8639, doi 10.3390/app14198639 | CC BY 4.0 | `src/motion/traits.ts`, `src/motion/rules.test.ts` |
| How far head and neck go on the trunk: 57.7 forward, 59.1 back, 42.1 and 41.4 to the sides, 71.1 and 70.2 round, healthy young adults moving by themselves | J. Turkish Spinal Surgery 2023, doi 10.4274/jtss.galenos.2023.33042 | Licence not confirmed; numbers only | `src/body/joints.ts` |
| Highest turning speed of each joint in walking and running | our own reading of the recordings in `tools/base-movimento` | CC0 and CMU, see there | `src/motion/rules.ts` |
| Segment masses as shares of body mass | de Leva 1996, J. Biomech. 29:1223 | published values | `src/motion/solver.ts` |
| Face distances, means and spreads of young adults | Menezes et al., Ribeirao Preto, stereophotogrammetry, 30 men and 30 women of 18-30 | https://www.scielo.br/j/rounesp/a/yjRhH3XwLjpZsvBh6v7Fgbp/?lang=en | CC BY 4.0 | `src/head/shape.ts`, `src/head/head.test.ts` |
| Head and ear sizes, correlations with breadth, weight and age | ANSUR II public release (US Army) | https://www.openlab.psu.edu/ansur2/ | Public release | `src/head/shape.ts` |
| Face changes from 20-40 to 41-65 (eye opening, nose, mouth, lips, philtrum) | Study of 84 Brazilian women (summarised in research notes, not re-read) | https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11552454/ | CC BY 4.0 | `src/head/shape.ts` |
| Skin absorbance by wavelength, melanin and blood axes, colour ranges | International Skin Spectra Archive, 9,195 face and neck spectra | https://doi.org/10.6084/m9.figshare.28228571 | CC BY 4.0 | `src/skin/tone`, `src/skin/fit_issa.py` |
| Colour matching functions and daylight | CIE 1931 2 degree observer, illuminant D65 | https://cie.co.at | Standard tables | `src/skin/tone/spectra.ts` |
| Subdivision surfaces | Catmull and Clark, 1978 | https://doi.org/10.1016/0010-4485(78)90110-0 | Method | `src/head/subdivide.ts` |
| Soft tissue depth at 14 places of the face, female and male means of Brazilian adults | Moritsugui et al. 2022, PLOS ONE, Table 3 | https://pmc.ncbi.nlm.nih.gov/articles/PMC9286276/ (CC BY 4.0) | `src/head/form.ts` |
| Hair pigments: absorption per unit of eumelanin and pheomelanin in red, green, blue | d'Eon, Francois, Hill, Letteri and Aubry 2011, Computer Graphics Forum 30(4), doi 10.1111/j.1467-8659.2011.01976.x, read in full | (c) the authors, Eurographics; published values | `src/hair/color.ts` |
| Colour of a mass of hair from the absorption of its fibres | Chiang, Bitterli, Tappan and Burley 2016, Computer Graphics Forum 35(2), doi 10.1111/cgf.12830, read in full | (c) the authors, Eurographics; formula written again | `src/hair/color.ts` |
| Three paths of light through a hair, their shifts and widths | Marschner, Jensen, Cammarano, Worley and Hanrahan 2003, doi 10.1145/882262.882345, Table 1 read in full | published values; our curves are fits by eye | `src/render/hair.ts` |
| Hairs per cm2 and fibre diameter of adults in Rio de Janeiro, density by kind of curl | Loussouarn et al. 2016, Eur. J. Dermatol., doi 10.1684/ejd.2015.2726, read in full | no licence stated; published values | `src/hair/spec.ts` |
| Share of men with pattern loss by age (16 % at 18-29, 53 % at 40-49) | Rhodes et al. 1998, doi 10.1111/j.1524-4725.1998.tb00009.x, abstract | published values | `src/hair/spec.ts` |
| Share of women with pattern loss by age (12 % in their 20s to 57 % past 80) | Gan and Sinclair 2005, doi 10.1111/j.1087-0024.2005.10102.x, Table IV read in full | (c) SID; published values | `src/hair/spec.ts` |
| Share of people with grey hair at 45-65 (74 %) and how much of it (27 %) | Panhard, Lozano and Loussouarn 2012, doi 10.1111/j.1365-2133.2012.11095.x, abstract | (c) BAD; published values | `src/hair/spec.ts` |
| Names and shapes of the cuts of 2026 and 2027 | videos of barbers and hairdressers, heard as transcripts: https://www.youtube.com/watch?v=1d62lo0cK1g, https://www.youtube.com/watch?v=6B088iSvaTw, https://www.youtube.com/watch?v=IUBPYzsFZAw, https://www.youtube.com/watch?v=gV1pcs6FGhc, https://www.youtube.com/watch?v=z8ABdqHQxh0, https://www.youtube.com/watch?v=SptkB8yGjKg | only names and descriptions; the numbers are ours | `src/hair/styles.ts` |
| How hair is built in Blender: clumps of three sizes, loose hairs over them, sparser cards towards the hairline, the hairline painted on the skin | https://www.youtube.com/watch?v=gYHI1ZVvaoA, https://www.youtube.com/watch?v=AspvRo1twvU, https://www.youtube.com/watch?v=3bw2SnKQhwA, https://www.youtube.com/watch?v=rpGX7zYYDIQ, heard as transcripts | only the ways of working; no file, card or texture of theirs | `src/hair/grow.ts` |
| Eyelash length, upper and lower, women and men | Kikuchi et al. 2015, 50 Japanese adults, https://www.oatext.com/A-study-of-normal-eyelashes-in-Japanese-individuals.php, read in full | CC BY | `src/hair/facial.ts` |
| Ear length of 17-24 and 45-59 year olds, as a test | ANSUR II public release, `earlength` by age | https://www.openlab.psu.edu/ansur2/ (public release) | `src/head/outside.test.ts` |
| Angle between nose and upper lip, as a test | Celebi et al. 2013, Turkish adults | https://pmc.ncbi.nlm.nih.gov/articles/PMC3606791/ (CC BY 3.0) | `src/head/outside.test.ts` |
| Height of the red of both lips by sex, as a test: Italian and Sudanese young adults as the two ends | Children 2021, 8, 574, tables 4 and 5 | https://pmc.ncbi.nlm.nih.gov/articles/PMC8304677/ (CC BY 4.0) | `src/head/outside.test.ts` |
| What one unit of body mass index and one year do to face, jaw arcs, ears and pupils | Own regression on the ANSUR II public CSVs, 1,986 women and 4,082 men, 17 to 58 years, with stature held | public release, as above | `tools/gnm/steer.ts` |
| What the years do to nose, lips, lids and eye opening | 84 Brazilian women, 20-40 against 41-65, tables read in full text through Europe PMC (PMC11552454) | CC BY 4.0 | `tools/gnm/steer.ts` |
| Average ancestry in Brazil: 60 % European, 27 % African, 13 % Indigenous | Nunes et al. 2025, Science, doi 10.1126/science.adl3564; the three shares were read in FAPESP's news report, not in the paper | facts quoted | `src/person/person.ts` |
| Top of the head to the chin and to the root of the nose | 1988 Anthropometric Survey of U.S. Army Personnel, NATICK/TR-89/044, headboard measures H30 and H37, 1,774 men and 2,208 women: 232.0 (SD 8.8) and 217.6 mm (8.5); 112.0 (6.9) and 105.3 mm (6.6) | US government work, https://archive.org/details/DTIC_ADA225094 | `src/head/base/own.ts` |
| Shape of the head | GNM Head 4.0, Google | Apache 2.0, tongue MIT; see `docs/face-base.md` | `src/head/base`, `tools/gnm` |
| Shape, joints, skin weights and pose folds of the learned body | MHR 1.2.2, Meta, github.com/facebookresearch/MHR | Apache 2.0, text and our changes in `docs/licences/mhr.txt` | `src/body/data`, `src/person/bodyTable.ts`, `src/body/skin.ts`, `src/body/folds.ts`, `tools/mhr` |
| Height of the head, chin to crown | 1988 Anthropometric Survey of U.S. Army Personnel, NATICK/TR-89/044, measure H30: men 232.0 mm (8.8, 1,774 people), women 217.6 (8.5, 2,208) | US Government | `src/person/targets.ts` |

## Assumptions of our own, not measurements

- Neck and head each take half of what the study measured for both together, because the solver shares a look evenly between them.
- The fat share that comes with a given body mass index in the ANSUR sample (30 % at 25.6 for women, 21 % at 27.7 for men, 1.2 points per unit). ANSUR II does not measure fat.
- The forms of our own in `tools/mhr/forms.ts`: where each one lies and how it fades is drawn by eye from general surface anatomy; how much of it a person gets comes from ANSUR II sizes where the survey has them.
- The least breadth of the trunk above the navel in `src/person/solve.ts` (0.89 of the navel's for women, 1.02 for men) and the closing of thighs less than 24 mm apart: chosen by eye.
- How much each girth moves when fat or muscle departs from that usual share.
- How age and body mass shorten the step, widen the base and lengthen the stance in `src/motion/walk.ts`: the direction follows the literature, the size of each factor is our own.
- Arm swing size, pelvis drop, turn and sway, and the counter-turn of the rib cage in `src/motion/walk.ts`: chosen by eye and by typical textbook values, not fitted to a data set.
- Guessed, with no source behind the numbers: the amplitudes of every bone shape (brow ridge, socket, temple, cheekbone, jaw, chin, vault), the fat gained per millimetre of tissue depth, the kinds of eyelid, nose, lip, chin and ear, what age does to them, eye height and tilt, brows, moles and iris colours.
- Hair: the share of each kind of curl, cut and shade, the radius and turn of waves and coils, how loosely hair packs (5 % solid), how tall coils stand, the hairline, the number of brow hairs, lashes and beard hairs, and the fall of density with age. The blue absorption of both pigments (1.1 and 0.84 where the paper has 1.37 and 1.05), the share of shine by kind of hair and the floor of light in black hair are ours, by eye under the light of `src/render/light.ts`. Published lash counts and beard densities were found only under non-commercial licences or second hand, so they are not used.
- The shares of East and West Asia in the default ancestry, how far one person strays from the average blend, and the melanin that goes with each origin.
- Everything in `tools/gnm/fields.ts` (sagging, hollows, folds, fullness), and 0.2 mm of lower face per unit of body mass index in `tools/gnm/steer.ts`.
- The shapes of the body's cross-sections (`src/body/sections.ts`): drawn from general surface anatomy, not traced or fitted to any image or data set.
- The calf is taken to be widest between 22 % and 38 % of the way from the knee to the ankle, the usual textbook place of the two heads of gastrocnemius.
- The standing hip and shoulder (`src/body/hip.ts`, `src/body/form.ts`): where each named line runs and how deep it is come from general surface anatomy, not from an image or a data set.
- The fold under the buttock is placed 23 mm (men) and 27 mm (women) below the crotch, give or take 5 mm.
- The outline of the chest is drawn a few percent wider than the surveyed bony breadth, for the muscles beside it.
- The raised arm (`src/body/raise.ts`, `src/body/joints.ts`): the usual textbook ratio is one degree of collarbone and shoulder blade for every two of the arm, and ours is less, chosen by eye; how it splits between them, how much the deltoid swells, how far the skin may stretch (twice before mixing, 2.5 on screen) and how round the armpit gets are our own choices. The method is as-rigid-as-possible deformation with smooth rotations (Sorkine and Alexa 2007; Levi and Gotsman 2015), written here from the idea, without their code.
- The amounts of movement listed as our own in `docs/movement.md`, under "Who changes what".
