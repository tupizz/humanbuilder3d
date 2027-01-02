# Sources of the numbers in the code

One row per source. Each session adds its own rows.

| What it feeds | Source | Licence / status | Where |
| --- | --- | --- | --- |
| Adult body sizes and their regressions on stature and weight | ANSUR II, U.S. Army Natick 2012, NATICK/TR-15/007, public CSVs from openlab.psu.edu/ansur2 | US Government; the report states "Approved for public release; distribution is unlimited" | `src/person/anthropometry.ts` |
| Median stature by age, 4 to 19 | CDC growth charts 2000, statage.csv, cdc.gov/growthcharts | US Government work. Source: U.S. Centers for Disease Control and Prevention, which does not endorse this project; free on its website | `src/person/growth.ts` |
| Fat and fat-free densities (900.7 and 1100 kg/m3) | Siri 1961, two-compartment model | published constants | `src/person/measure.ts` |
| Joint angles of walking, mean and spread of 42 adults at 0.88, 1.26 and 1.58 m/s | Fukuchi, Fukuchi and Duarte, PeerJ 6:e4640 (2018); data set doi 10.6084/m9.figshare.5722711 | CC BY 4.0: the article, and the data in its DOI record | `src/motion/gaitData.ts` |
| Wave height, palm orientation, lateral motion and a rate near 1 Hz | [Kendon, A description of some human greetings, section on the wave](https://www.justinecassell.com/discourse/pdfs/kendon_description_greetings.pdf) and [Jouaiti, ch. 3, supported-arm experiment](https://docnum.univ-lorraine.fr/public/DDOC_T_2020_0035_JOUAITI.pdf), read 2026-12-31 | Observations and one frequency only. No film, figure or recording copied. | [Movement targets](movement.md#targets-set-before-posing) |
| Eye, head and arm order in pointing, and how to measure the finger ray | [Combined gaze and pointing task](https://pubmed.ncbi.nlm.nih.gov/18060545/) and [Mayer et al., Modeling Distant Pointing](https://www.medien.ifi.lmu.de/pubdb/publications/pub/mayer2015modelingdistant/mayer2015modelingdistant.pdf), read 2026-12-31 | Sequence and measurement method only. Our own timing and angles. | [Movement targets](movement.md#targets-set-before-posing) |
| Conversation, preparation, stroke, hold and retraction | [ter Bekke, Drijvers and Holler, Cognitive Science 48 (2024)](https://doi.org/10.1111/cogs.13140), [full text](https://pure.mpg.de/rest/items/item_3565972_2/component/file_3565973/content), read 2026-12-31 | Observations only. We chose how to divide the turns. The arm motion comes from Rocketbox. | [Movement targets](movement.md#targets-set-before-posing) |
| Rocketbox greetings, checked 2026-12-31 | [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox/tree/0943055db6ec570bcef9f2c8b41c9e5467c808f9), [MIT](https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/LICENSE.md) | “Permission is hereby granted, free of charge, to any person obtaining a copy”. The notice applies to the repository including its animation files. Capture unconfirmed. See the scope and checksums below. | `src/motion/real/data/wave.json` |
| Rocketbox conversation and listening, checked 2026-12-31 | [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox/tree/0943055db6ec570bcef9f2c8b41c9e5467c808f9), [MIT](https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/LICENSE.md) | “Permission is hereby granted, free of charge, to any person obtaining a copy”. The notice applies to the repository including its animation files. Capture unconfirmed. See the scope and checksums below. | `src/motion/real/data/talk.json` |
| Times, angles and course of the hand when 23 people point, checked 2026-12-31 | [Whiffing, Langlotz, Lutteroth, Sharma and Clarke, Dataset for "Understanding Freehand Cursorless Pointing Variability and Its Impact on Selection Performance"](https://doi.org/10.15125/BATH-01594), University of Bath Research Data Archive, 2025 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We kept group percentiles and a line fitted to chest rotation. See the scope and checksums [below](#recordings-of-people). | `src/motion/real/data/point.json` |
| Mesh2Motion, checked 2026-12-31 | [Project](https://mesh2motion.org/) and [CC0 1.0 dedication](https://github.com/Mesh2Motion/mesh2motion-app/blob/342da14956893dab0d2a4687588c2ce09f423e01/LICENSE-CC0.MD) | “All 3d models, blend files, rigs, animations”. The author says “the animations are hand-keyed”. | No assets used. |
| Joint angles of running at 2.5 and 3.5 m/s, contact time, step period, rise of the body | Fukuchi, Fukuchi and Duarte, PeerJ 5:e3298 (2017); data set doi 10.6084/m9.figshare.4543435 | CC BY 4.0: the article, and the data in its DOI record (the page itself shows no licence) | `src/motion/studies.ts` |
| Joint angles on stairs, risers 12, 14.6 and 16.2 cm | Reznick et al. 2021 (PMC8553836); data figshare 10.6084/m9.figshare.c.5175254 | Article CC BY 4.0, data CC0 | `src/motion/studies.ts`, `src/motion/real/learned.ts` |
| Walking speeds, stride, width, rise of the body by age; stair cadence | Lencioni, Carpinella, Rabuffetti, Marzegan and Ferrarin 2019 (PMC6897988); data figshare c.4494755 | Article CC BY 4.0, data CC0 | `src/motion/studies.ts`, `src/motion/mover.ts` |
| Old people take longer to crouch, most of all on the way down; how much longer is our choice | Fukagawa et al. 2012, 22 people of 21 to 75 (PubMed 21511482), read in its abstract | No number and no text taken | `src/motion/real/acting.ts` |
| How long people take to go down for something on the floor and come up: 3.07 s with a spread of 1.31 past 60 and 2.49 with 0.55 when young, for a squat with a reach (26 and 33 people); 2.62 with 0.94, some 460 old people who picked something up; reaching down alone 2.6 with 1.2 and 2.3 with 1.1, 12 old and 13 young women told to be fast. How it is shared between down and up is our choice | Kuo et al. 2011 (Gait Posture 33:124, PubMed 21095128); a Korean study of falls (JAKO201433150757428); Hernandez et al. 2013 (J Gerontol A 68:960, PMC3712359). All three read only in the excerpts of a search, not in full: whether the 3.07 s hold the way up is not said there | Numbers only, no text taken | `src/motion/real/acting.ts` |
| What a box in front and a weight in one hand change in the walk of the same person: time of a stride, hip, knee, turn of the chest, arms | Goršič, Dai and Novak, University of Wyoming, data set doi 10.5281/zenodo.3941377; our own means of ten people, no file of theirs in the repository | CC BY 4.0 | `src/motion/real/load.ts`, `src/motion/real/handed.ts`, `docs/carrying.md` |
| Strides and lean with a load on one shoulder: strides of 1.59 m and not 1.72, 57.4 in a minute and not 54.6, the spine 8.5 degrees to the side and not 1.9; ten youths of 11 to 13 with a bag on a strap | Pascoe et al. 1997, doi 10.1080/001401397187928, read in its abstract | No open licence; numbers only | `src/motion/real/load.ts`, `src/motion/real/shoulder-right.test.ts` |
| The most somebody lifts until told otherwise, 23 kg | The revised lifting equation of NIOSH: Waters et al. 1993, doi 10.1080/00140139308967940 | No open licence; one number only | `src/motion/real/load.ts` |
| How bent the elbows of people are who come up with a load, five workers, to compare ours with | AndyData-lab-onePerson, https://zenodo.org/records/3254403 | CC BY 4.0; measured only, nothing of it is in the package | `docs/carrying.md` |
| Arm swing by age | Mirelman et al. 2015 (PMC4549059) | CC BY | `src/motion/traits.ts` |
| Pelvis and trunk ranges, speed and stride by age and sex | PMC10828227, doi 10.1007/s11357-023-01028-5 | No open licence; a few averages, no table or figure copied | `src/motion/traits.ts` |
| Stance share and width in old adults | Hollman et al. 2011 (PMC3104090) | Author manuscript, no open licence; numbers only | `src/motion/traits.ts` |
| Walking with obesity: speed, stride, stance, joint ranges | PMC8434679 | CC BY | `src/motion/traits.ts` |
| Angle from the seventh vertebra to the ear: 48.8 degrees, 50.1 in women and 47.5 in men, 1.6 less for each decade; 122 adults seated against a backrest, eyes on the horizon | Applied Sciences 2024, 14, 8639, doi 10.3390/app14198639 | CC BY 4.0 | `src/motion/traits.ts`, `src/motion/rules.test.ts` |
| How far head and neck go on the trunk: 61.2 forward and back, 40.4 and 40.6 to the sides, 74.3 and 75.5 round; 38 adults with no neck pain, mean age 34, moving by themselves, values of the CROM device | "Validity and reliability of Veloflex to measure active cervical range of motion in asymptomatic and symptomatic subjects", PeerJ 2021, doi 10.7717/peerj.11228, table 2, https://pmc.ncbi.nlm.nih.gov/articles/PMC8029663/ | CC BY 4.0 | `src/body/joints.ts` |
| Standing seen from the side: line of gravity 48 mm ahead of the ankle, hip 62, knee 24, ear 48, knee 1.6 degrees past straight (standard deviation 4.5); X-rays and a force plate, 136 adults | Hasegawa et al. 2017 (PMC5382592) | CC BY | `src/motion/traits.ts` |
| Standing seen from the side: places of hip, knee and mass and bend of the knee, 114 adults with markers | our own reading of the recordings in `tools/base-movimento` | see there | `src/motion/traits.ts`, `src/motion/rules.ts` |
| The learned walk: curves by sex, age, height, build and speed, how strides differ, how the hand swings | Van Criekinge et al., 138 adults of 21 to 86 walking with markers, figshare 24192480 | CC0; reduced to curves by us, no recording kept | `src/motion/real/data/gait.json` |
| The learned walk of a second laboratory; stairs | Lencioni et al., figshare c.4494755 | CC0; reduced to curves by us, no recording kept | `src/motion/real/data/gait.json`, `src/motion/real/data/stairs.json` |
| The learned run, first steps, stops, crouch, lift and pick: 15 stretches and 21 pieces of a few young people | Carnegie Mellon University Graphics Lab motion capture database. "The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217." | Free for any use, also inside products; the data itself may not be sold, not even in another format. We ship reduced pieces that only move our own bodies, in files that hold nothing else; terms, mirror and changes in `src/motion/real/data/LICENSE-CMU.txt` | `src/motion/real/data/run.json`, `src/motion/real/data/steps.json`, `src/motion/real/data/acts.json` |
| Where people look on stairs: at the steps as they begin and end, ahead in between | Ghiani et al. 2023, Journal of Vision | Licence not confirmed; used as an idea, how far the head goes is ours | `src/motion/mover.ts` |
| Highest turning speed of each joint in walking and running | our own reading of the recordings in `tools/base-movimento` | CC0 and CMU, see there | `src/motion/rules.ts` |
| How people wait: weight, trunk, head and arms of 50 people of 22 to 65 | StayStill, zenodo.org/records/18741736 (arxiv.org/abs/2605.13693), read on 2026-12-27 | MIT License, "Copyright (c) [2026] [Eneko Atxa landa]"; the notice goes with substantial portions | `src/life/waits.json`, `tools/base-espera` |
| Segment masses as shares of body mass | de Leva 1996, J. Biomech. 29:1223 | published values | `src/motion/solver.ts` |
| Face distances, means and spreads of young adults | Menezes et al., Ribeirao Preto, stereophotogrammetry, 30 men and 30 women of 18-30 | https://www.scielo.br/j/rounesp/a/yjRhH3XwLjpZsvBh6v7Fgbp/?lang=en | CC BY 4.0 | `src/head/shape.ts`, `src/head/head.test.ts` |
| Head and ear sizes, correlations with breadth, weight and age | ANSUR II public release (US Army) | https://www.openlab.psu.edu/ansur2/ | Public release | `src/head/shape.ts` |
| Face changes from 20-40 to 41-65 (eye opening, nose, mouth, lips, philtrum) | Study of 84 Brazilian women (summarised in research notes, not re-read) | https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11552454/ | CC BY 4.0 | `src/head/shape.ts` |
| Skin absorbance by wavelength, melanin and blood axes, colour ranges | International Skin Spectra Archive, 9,195 face and neck spectra | https://doi.org/10.6084/m9.figshare.28228571 | CC BY 4.0 | `src/skin/tone/colour.ts`, `tools/skin` |
| Colour matching functions and daylight | CIE 1931 2 degree observer (doi 10.25039/CIE.DS.xvudnb9b) and illuminant D65 (doi 10.25039/CIE.DS.hjfjmt59), International Commission on Illumination | https://cie.co.at | CC BY-SA 4.0; the tables stay in one file of the tools and do not enter the package | `tools/skin/cie.ts` |
| How often light is turned aside and lost in skin, in red, green and blue ("Skin1") | Jensen, Marschner, Levoy and Hanrahan 2001, A Practical Model for Subsurface Light Transport (doi 10.1145/383259.383319) | https://graphics.stanford.edu/papers/bssrdf/ | Six published values, no code or image | `src/skin/scatter.ts` |
| How much of the light comes out how far away | Christensen and Burley 2015, Approximate Reflectance Profiles for Efficient Subsurface Scattering, Pixar Technical Memo 15-04 | https://graphics.pixar.com/library/ApproxBSSRDF/ | Formula; the table made from it on a ball is our own | `src/skin/scatter.ts` |
| How far light travels in the skin of 149 faces, used to compare | Weyrich and others 2006, Analysis of Human Faces using a Measurement-Based Skin Reflectance Model (doi 10.1145/1141911.1141987) | https://people.csail.mit.edu/wojciech/FaceAnalysis/ | Published means, not in the code | `docs/light.md` |
| Subdivision surfaces | Catmull and Clark, 1978 | https://doi.org/10.1016/0010-4485(78)90110-0 | Method | `src/head/subdivide.ts` |
| Soft tissue depth at 14 places of the face, female and male means of Brazilian adults | Moritsugui et al. 2022, PLOS ONE, Table 3 | https://pmc.ncbi.nlm.nih.gov/articles/PMC9286276/ (CC BY 4.0) | `src/head/form.ts` |
| Hair pigments: absorption per unit of eumelanin and pheomelanin in red, green, blue | d'Eon, Francois, Hill, Letteri and Aubry 2011, Computer Graphics Forum 30(4), doi 10.1111/j.1467-8659.2011.01976.x, read in full | (c) the authors, Eurographics; published values | `src/hair/color.ts` |
| Colour of a mass of hair from the absorption of its fibres | Chiang, Bitterli, Tappan and Burley 2016, Computer Graphics Forum 35(2), doi 10.1111/cgf.12830, read in full | (c) the authors, Eurographics; formula written again | `src/hair/color.ts` |
| Three paths of light through a hair, their shifts and widths | Marschner, Jensen, Cammarano, Worley and Hanrahan 2003, doi 10.1145/882262.882345, Table 1 read in full | published values; our curves are fits by eye, except the two below | `src/render/hair.ts` |
| How light through a hair and light once round inside it spread around the fibre: exp(-3.65 cos - 3.98) and exp(17 cos - 16.78) | Karis 2016, Physically Based Hair Shading in Unreal, SIGGRAPH course, Epic Games | formulas written again | `src/render/hair.ts`, `tools/hair-render.ts` |
| Hairs per cm2 and fibre diameter of adults in Rio de Janeiro, density by kind of curl | Loussouarn et al. 2016, Eur. J. Dermatol., doi 10.1684/ejd.2015.2726, read in full | no licence stated; published values | `src/hair/spec.ts` |
| Share of men with pattern loss by age (16 % at 18-29, 53 % at 40-49), a check on the counts below | Rhodes et al. 1998, doi 10.1111/j.1524-4725.1998.tb00009.x, abstract | published values | `src/hair/hair.test.ts` |
| Share of men by age and type of loss, Europe | Norwood 1975, 1000 men, only as reproduced in the excerpt of Unger, Hair Transplantation, 5th ed. 2011; the paper itself was not read | published values | `src/hair/spec.ts` |
| Share of men by age and type of loss, Africa | Adamu, Shehu and Ogunbiyi 2020, 400 men of Kano, read; only ten men past 70 | published values | `src/hair/spec.ts` |
| Share of men by age and type of loss, East Asia | Su and Chen 2007, doi 10.1001/archderm.143.11.1401, 740 men of Taiwan, table read; under 40 Paik et al. 2001, Korea, abstract | published values | `src/hair/spec.ts` |
| Share of women with thin hair by age, East Asia | Paik et al. 2001, Korea, abstract | published values | `src/hair/spec.ts` |
| Share of women with pattern loss by age (12 % in their 20s to 57 % past 80) | Gan and Sinclair 2005, doi 10.1111/j.1087-0024.2005.10102.x, Table IV read in full | (c) SID; published values | `src/hair/spec.ts` |
| Share of people with grey hair at 45-65 (74 %) and how much of it (27 %); share of people of 50 with half of it grey (6-23 %). A count of 200 of our people was compared with these; how grey a head with that share looks was set by eye | Panhard, Lozano and Loussouarn 2012, doi 10.1111/j.1365-2133.2012.11095.x, abstract | (c) BAD; published values | `src/hair/spec.ts` |
| Names and shapes of the cuts of 2026 and 2027 | videos of barbers and hairdressers, heard as transcripts: https://www.youtube.com/watch?v=1d62lo0cK1g, https://www.youtube.com/watch?v=6B088iSvaTw, https://www.youtube.com/watch?v=IUBPYzsFZAw, https://www.youtube.com/watch?v=gV1pcs6FGhc, https://www.youtube.com/watch?v=z8ABdqHQxh0, https://www.youtube.com/watch?v=SptkB8yGjKg | only names and descriptions; the numbers are ours | `src/hair/styles.ts` |
| How often each cut is drawn, among them hair that is tied: 19 to 22 % of women and 5 % of men | no count was read; the weights are by eye, and the shares are what 1500 people drawn at each age and sex came to | our choice, not a study | `src/hair/styles.ts` |
| How hair is built in Blender: clumps of three sizes, loose hairs over them, sparser cards towards the hairline, the hairline painted on the skin | https://www.youtube.com/watch?v=gYHI1ZVvaoA, https://www.youtube.com/watch?v=AspvRo1twvU, https://www.youtube.com/watch?v=3bw2SnKQhwA, https://www.youtube.com/watch?v=rpGX7zYYDIQ, heard as transcripts | only the ways of working; no file, card or texture of theirs | `src/hair/grow.ts` |
| Lengths of the stretches of the hairline of ten men and ten women, and the place of sideburn and nape | "Hairline as a Neurosurgical Landmark", Cureus, 2026, Table 1 read | published values | `src/hair/scalp.ts`, `docs/hair-tied.md` |
| Distance of the temple hair from the line between earlobe, ear and eye | "Defining Temporal Hairline Landmarks", PubMed 28445376, abstract | published values | `docs/hair-tied.md` |
| Depth, border and angles of the soft zone at the front | Shapiro and Shapiro, "Hairline Design and Frontal Hairline Restoration", the part on the zone read | published values | `src/hair/grow.ts`, `docs/hair-tied.md` |
| Order of the layers at the edge of tied hair | videos heard as transcripts: https://www.youtube.com/watch?v=PoVmPVAO2m0, https://www.youtube.com/watch?v=RkpJ4LGJrf8, https://www.youtube.com/watch?v=rpGX7zYYDIQ, https://www.youtube.com/watch?v=7sHuLOrbOzo | method only | `src/hair/grow.ts` |
| Eyelash length, upper and lower, women and men | Kikuchi et al. 2015, 50 Japanese adults, https://www.oatext.com/A-study-of-normal-eyelashes-in-Japanese-individuals.php, read in full | CC BY | `src/hair/facial.ts` |
| Ear length of 17-24 and 45-59 year olds, as a test | ANSUR II public release, `earlength` by age | https://www.openlab.psu.edu/ansur2/ (public release) | `src/head/outside.test.ts` |
| Angle between nose and upper lip, as a test | Celebi et al. 2013, Turkish adults | https://pmc.ncbi.nlm.nih.gov/articles/PMC3606791/ (CC BY 3.0) | `src/head/outside.test.ts` |
| Height of the red of both lips by sex, as a test: Italian and Sudanese young adults as the two ends | Children 2021, 8, 574, tables 4 and 5 | https://pmc.ncbi.nlm.nih.gov/articles/PMC8304677/ (CC BY 4.0) | `src/head/outside.test.ts` |
| What one unit of body mass index and one year do to face, jaw arcs, ears and pupils | Own regression on the ANSUR II public CSVs, 1,986 women and 4,082 men, 17 to 58 years, with stature held | public release, as above | `tools/gnm/steer.ts` |
| What the years do to nose, lips, lids and eye opening | 84 Brazilian women, 20-40 against 41-65, tables read in full text through Europe PMC (PMC11552454) | CC BY 4.0 | `tools/gnm/steer.ts` |
| Average ancestry in Brazil: 60 % European, 27 % African, 13 % Indigenous | Nunes et al. 2025, Science, doi 10.1126/science.adl3564; the three shares were read in FAPESP's news report, not in the paper | facts quoted | `src/person/person.ts` |
| Top of the head to the chin and to the root of the nose | 1988 Anthropometric Survey of U.S. Army Personnel, NATICK/TR-89/044, headboard measures H30 and H37, 1,774 men and 2,208 women: 232.0 (SD 8.8) and 217.6 mm (8.5); 112.0 (6.9) and 105.3 mm (6.6) | US government work, https://archive.org/details/DTIC_ADA225094 | `src/head/base/own.ts` |
| How long a smile and a raised brow take to come, and how far apart their two sides are: smile 0.600 s (SD 0.245) with 0.169 s between the sides, brow 0.738 s (SD 0.543) with 0.074 s, all of them spontaneous | Schmidt, Bhattacharya and Denlinger 2009, "Comparison of deliberate and spontaneous facial movement in smiles and eyebrow raises", J Nonverbal Behav 33, 35-45, https://pmc.ncbi.nlm.nih.gov/articles/PMC2843933/, table 1 | Published values; no text taken | `src/head/acting.ts` |
| A move that sets off and arrives with the least jerk | Flash and Hogan 1985, "The coordination of arm movements", J Neurosci 5, 1688-1703; measured on arms, and taken over for the face | Published formula | `src/head/acting.ts` |
| Shape of the head | GNM Head 4.0, Google | Apache 2.0, tongue MIT; see `docs/face-base.md` | `src/head/base`, `tools/gnm` |
| Share of a breath that the ribs and the belly make room for, somebody standing: 58 % and 42 %. Our own mean of the published table: 56.4 % for the ribs in 10 men (SD 8.1) and 59.8 % in 10 women (SD 7.8), runners aged about 19 at rest without a mask; the two are too close to tell apart | "Respiratory pattern change in female and male runners by respiratory tract restriction using a respirator", PLOS ONE 2026, doi 10.1371/journal.pone.0353784; data at https://doi.org/10.5281/zenodo.18514937 | CC BY 4.0, paper and data | `src/body/breath.ts` |
| Shape, joints, skin weights and pose folds of the learned body | MHR 1.2.2, Meta, github.com/facebookresearch/MHR | Apache 2.0, text and our changes in `docs/licences/mhr.txt` | `src/body/data`, `src/person/bodyTable.ts`, `src/body/skin.ts`, `src/body/folds.ts`, `tools/mhr` |
| Height of the head, chin to crown | 1988 Anthropometric Survey of U.S. Army Personnel, NATICK/TR-89/044, measure H30: men 232.0 mm (8.8, 1,774 people), women 217.6 (8.5, 2,208) | US Government | `src/person/targets.ts` |
| Waist, seat, thigh, upper arm, hip bones, shoulders and sitting height by age, 25 to 85 | NHANES III 1988 to 1994, Vital and Health Statistics series 11 no. 249; what it finds at each age less what our regressions give for that height and weight | US Government, "All material appearing in this report is in the public domain" | `src/person/years.ts` |
| Chest, its depth and calf by age; how much of the waist's gain is depth and how much breadth | ANSUR II, our own regressions on stature, weight and age, 17 to 58 years | US Government, as above | `src/person/years.ts` |
| Where the fat goes: waist by hip of the most and the least abdominal people of one sex, body mass index, share of fat and age, 5th and 95th of a hundred | NHANES 2017-2018, body measures and whole-body X-ray (BMX_J, DXX_J, DEMO_J), our own regression over 1,056 women and 1,015 men of 20 to 59 years; wwwn.cdc.gov/nchs/nhanes | US Government, public domain | `src/person/pattern.ts`, `src/person/pattern.test.ts` |
| How hip, thigh, calf, arm, chest and the depth and breadth of the waist go with waist by hip, at one height, weight and age | ANSUR II, our own regressions over 1,986 women and 4,082 men | US Government, as above | `src/person/pattern.ts` |
| Muscle lost after 70 | NHANES 1999 to 2004, Vital and Health Statistics series 11 no. 250: lean mass of arms and legs falls from 60 to 79 years to 80 and over by 15 % in men and 11 % in women; the weights by age in no. 249 agree when the share of fat stays | US Government, public domain | `src/person/person.ts` |
| Weight of the people drawn by a seed: shares over 25 and over 30 kg/m2 by sex and age | IBGE, Pesquisa Nacional de Saude 2019, table 8168, sidra.ibge.gov.br/tabela/8168, read on 2026-12-28 | Public official statistics | `src/person/person.ts` |
| Round of the back, tilt of the pelvis and how far the neck stands ahead of the sacrum, by decade and sex; spread of back (8 degrees) and pelvis (6) among people of one age | Asai and others 2017, Wakayama Spine Study, PMC5460860, standing X-rays | CC BY | `src/person/posture.ts` |
| Round of the back between the fourth and twelfth vertebra of the chest: 33.9 degrees under 40 years, 40.1 from 40 to 60, 47.6 over 60 | review of 34 studies, PMC8268398 | CC BY 4.0 | `src/person/posture.ts` |
| The head falls forward 1.6 degrees a decade, spread 6.6 to 6.8 degrees, seated | Applied Sciences 2024, 14, 8639, doi 10.3390/app14198639 | CC BY 4.0 | `src/person/posture.ts` |
| Slope of the shoulder, length from neck to its tip, girth of the arm at the armpit | 1988 Anthropometric Survey of U.S. Army Personnel, NATICK/TR-89/044, measures D32, 92 and 7, medians: women 25.8 degrees, 144.7 and 289.8 mm, men 26.4 degrees, 150.2 and 334.1 mm | US Government | checks in `docs/body-base.md` |
| Walking becomes running near a Froude number of 0.5 | Alexander 1989, doi 10.1152/physrev.1989.69.4.1199 | No open licence; one number only | `src/motion/mover.ts` |
| Old people move their weight fully over four times less often | Prado et al. 2011, doi 10.1016/j.gaitpost.2010.10.003 | No open licence; one number only | `src/life/wait.ts`, `src/motion/real/acting.ts` |
| The heavier the load in front, the further back the trunk; by how much is our choice | Ahn et al. 2022, doi 10.1016/j.humov.2022.102981, read in its abstract | No number and no text taken | `src/motion/real/laden.ts` |

## Which data file comes from which source

| File | Source | Licence |
| --- | --- | --- |
| `src/motion/real/data/run.json` | CMU | terms in `src/motion/real/data/LICENSE-CMU.txt` |
| `src/motion/real/data/steps.json` | CMU | the same |
| `src/motion/real/data/acts.json` | CMU | the same |
| `tools/base-movimento/data/band-run.json` | CMU; used by a test, not in the package | the same |
| `src/clothes/maps.ts` | `tools/clothes/levels.ts` reduces the meshes of long sleeves, shorts and socks fitted to MHR 1.2.2 bodies and records which vertices to merge at each distance. | Apache 2.0 (`docs/licences/mhr.txt`) |
| `src/clothes/front.i16.gz` | `tools/clothes/waist.ts` measures clothing cut from the MHR 1.2.2 mesh in poses from CMU (`acts.json`) and our own `POSES.squat`. `tools/clothes/front.ts` packs the coordinates for the waist test. | Apache 2.0 for the mesh (`docs/licences/mhr.txt`), CMU for the motion (`src/motion/real/data/LICENSE-CMU.txt`) |
| `src/motion/real/data/gait.json` | Van Criekinge, and Lencioni for other speeds | CC0 |
| `tools/base-movimento/data/band-walk.json` | Van Criekinge and Lencioni; used by a test, not in the package | CC0 |
| `src/motion/real/data/stairs.json` | Lencioni | CC0 |
| `src/motion/real/data/wave.json` | Microsoft Rocketbox | MIT |
| `src/motion/real/data/talk.json` | Microsoft Rocketbox | MIT |
| `src/motion/real/data/point.json` | University of Bath, BATH-01594 | CC BY 4.0 |
| `src/motion/gaitData.ts` | Fukuchi 2018 | CC BY 4.0 |
| `src/motion/studies.ts` | Fukuchi 2017, Reznick 2021 and Lencioni 2019, numbers from the articles and their data | articles and the data of Fukuchi CC BY 4.0, data of the other two CC0 |

The other data files, in `src/body/data`, come from MHR (Apache 2.0).
`docs/*-baseline.json` and `src/motion/golden.json` are records of our own tests.

## Assumptions of our own, not measurements

- What each of the eight expressions does to a face, which part of it begins, how long head and lids take, the small stir of a face that is held, and how deep the skin folds (`src/head/moods.ts`, `src/head/acting.ts`, `src/render/skin.ts`): by eye.
- In a crouch, how deep somebody goes, how far hips and trunk give way for the heels to stay down, and the hands on the thighs (`src/motion/real/acting.ts`).
- How much somebody who stays down breathes and sways: about one degree of the back and up to a centimetre of the hips, by eye (`src/motion/real/acting.ts`).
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
- The breath (`src/body/breath.ts`): 7 ml for each kilogram that the stature stands for is the usual textbook volume of a quiet breath (the weight after Devine 1974). Where on the trunk each shape begins, is largest and ends, and that the front moves most and the back not at all, is our own choice. How many millimetres the skin moves follows from the volume and was not compared with a measured person.
- The amounts of movement listed as our own in `docs/movement.md`, under "Who changes what".
- The years, guessed: chest and calf after 65 (the survey behind them ends at 58), low on the thigh six tenths of what the thigh loses, all the stature lost taken from the trunk, and that a person of 90 is like one of 85.
- Where the fat goes, guessed: straight lines from the middle to each end, that the ribs follow three quarters of what the waist does, that the tapes pull up to half again as hard and the usual shape twice as hard away from the middle, that all of it grows with the height, and one distance to each end for everybody of one sex. NHANES tapes the waist over the hip bone and ours is at the navel. No man of that survey carries the 42 % of fat ours may have, so his range is drawn on from leaner men.
- Weight of drawn people, guessed: 2 % under 18.5 kg/m2, how the share of fat rises with the weight (1.3 points for each kg/m2), and straight lines between the middles of the survey's age groups. The limits of the body model cut the heaviest and the oldest.
- Posture, guessed: the added round of 0, 4, 8, 12 and 16 degrees at 40, 55, 65, 75 and 85 lies between the two studies, which measure different vertebrae; that back, pelvis and head vary apart from each other and as much in old people as in young ones; that nobody goes past 1.8 spreads; the spread of the head taken from seated people; how the bend is shared out along the back and the neck.
- The shapes of age in `tools/mhr/age.ts` (belly, its sides, under it, hip bones, seat, front and back of the thigh, calf, cap of the shoulder, chest above and below, under the arm): places and depths drawn by eye. How much of them shows by age, that they show less in lean people and in men, and how far the small of the back is held when the pelvis tips (`YEARS_SHOW` in `src/person/years.ts`): guessed.
- Knees out or in: 500 knees of adults without complaints stand 1.9 degrees bowed in men and 0.8 in women, spread 2.4 and 2.1 (Bellemans and others 2012, Clinical Orthopaedics and Related Research 470, table 1). A degree is taken as 3.7 mm at the knee, and the model's own leg as the middle of both sexes.
- Muscle on the tape: 6.1 kg of fat-free mass came with 501 mm2 more triceps (Bhasin and others 1996, New England Journal of Medicine 335). From that, 2.6 mm of upper arm a kilo, taken as 2 because the fat it replaces goes; chest 3.5 mm by the 9 cm of chest to 3 of arm between elite and novice bodybuilders (Sukwong and others 2022), less the fat again; forearm and calf 1 mm, guessed.
- Guessed, drawn or chosen by eye: every shape in `tools/mhr/bones.ts`, `muscle.ts`, `hang.ts` and `legs.ts`; how strongly lean people show bone and trained ones muscle; that flesh starts to hang at 34.5 % fat in women and 23.5 % in men and hangs more with age; the spread of the calf's height (12 mm), of its shape (4.5 mm) and of the thigh to the front (6 mm); the wrist joint of the model 9 mm under the crease the survey measures from; hands of one size that differ by 2 % in girth.


## Recordings of people

`tools/free-moves/people.ts` reads these files, refuses any that differs from its checksum, and writes the same bytes every time.
The recordings stay outside the repository.

For `point.json` we read six trials of each of 23 people from the [Bath data set](https://doi.org/10.15125/BATH-01594), 138 files and an index.
Age, gender and the original participant codes were removed before we opened them.
We kept 123 reaches on the same side as the pointing arm.
The file contains group percentiles and a regression of chest turn on target azimuth, with one median pair per person per column.
The fingertip angle uses the 84 straight reaches with both a tracked eye position and an index tip.
The index direction uses 105 straight reaches.
See [How people point](movement.md#how-people-point) for the exclusions, units and fit.
The original trials and individual curves stay on the Mac.
The SHA-256 of the index is `16e2ef4575af608a37b3c57fe7ef12f02ba19a0c4bacb22364c59b541006a5a7`.
The list of the 138 checksums, one line per file in the format of `shasum`, has the SHA-256 `6772e54fc97a36d16a88032a590b8c8bb7f3f2d1a058cdc51ab3647367512dd6`.

We also reduced the two files below for waving and talking and kept the result [out of the library](movement.md#recordings-we-looked-at-for-waving-and-talking).

| File | From | SHA-256 |
| --- | --- | --- |
| `Waving_ID.bvh` | [100STYLE](https://doi.org/10.1145/3522618) by Ian Mason, Sebastian Starke and Taku Komura, CC BY 4.0 | `7a3386f6269eb5ef78725f92748af23174c493f495655149b4fe44363f1b1101` |
| `Female1_D3_ConversationGestures.bvh` | [Open Motion Project by ACCAD/The Ohio State University](https://accad.osu.edu/research/motion-lab/mocap-system-and-data), licensed under [CC BY 3.0 Unported](https://creativecommons.org/licenses/by/3.0/) | `e04a5dfb68f58ef0d47bbbe062c7e021965b53d7d84c32fd43e7f0251256df66` |

## Microsoft Rocketbox arm angles

We read the skeleton animation channels from [Assets/Animations](https://github.com/microsoft/Microsoft-Rocketbox/tree/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations) on 2026-12-31.
The revision was `0943055db6ec570bcef9f2c8b41c9e5467c808f9`.
Microsoft lists 417 animations in its April 2022 release notes.
The project's lead author at Microsoft [added that directory on 2022-03-26](https://github.com/microsoft/Microsoft-Rocketbox/commit/2dbf249c), after the move to MIT in 2020.
The root MIT licence has no exclusion for the directory.
That is the basis for using the files under MIT.
The README mentions the avatars explicitly and [issue 24](https://github.com/microsoft/Microsoft-Rocketbox/issues/24) had no confirmation from Microsoft about the FBX files when checked.
The project page does not say whether the movements were recorded from people.
We treat their origin as unconfirmed.
We keep selected arm, chest and head angles, relative wrist heights and the Microsoft notice in `LICENSE-Rocketbox.txt`.
Five excerpts from one listening take supply the responses between turns.
No model or original clip is included.

SHA-256 of the inputs to `tools/free-moves/reduce.ts` under `Assets/Animations/all_animations_max_motextr_static/`

| File | SHA-256 |
| --- | --- |
| `m_wave_01.max.fbx` | `42ec91d2f077fe02321b2e929d878b10ec86936c3c43d11310001050a4d79c73` |
| `f_wave_01.max.fbx` | `1a7461a5b44f258ac75b89e4885e692837d052dfb0070dfd7e79af86a8054b94` |
| `m_gestic_listen_neutral_03.max.fbx` | `197cf1f245b8167254a9ae6334e823161c1e2fe91bc0381b50090f3098f34dc5` |
| `m_gestic_talk_neutral_01.max.fbx` | `4c2b9ff481a9538dafbbe7f6aa6ffd6b948b5d34bb16a1e2052e943bbbbd3cd8` |
| `m_gestic_talk_neutral_02.max.fbx` | `873aa94a71685fe97df66df916dc5f90af1fece3a8cc5f398cccc4402a4afd90` |
| `f_gestic_talk_neutral_01.max.fbx` | `fee2c764dcfac6f2edd85e73e11b1a13aac305372cbd657207d4c947b21a2476` |
| `m_gestic_talk_neutral_03.max.fbx` | `e85f8ac01fd5464ba6a0c8971e5f665b234dc392f997dc29a9768385c4d5c2a4` |
| `f_gestic_talk_neutral_03.max.fbx` | `f329f2be92e2c0acbf3b20650126088c851ad53d0a942abda3f855f8038f2249` |

The comparison uses these additional files under `Assets/Animations/all_animations_max_motextr_xy/` from the same revision.
They stay outside the distribution.

| File | SHA-256 |
| --- | --- |
| `f_run_neutral.max.fbx` | `3665a15cc1fea263ffb642b22e0a12c7d3bc771fead869f8fec3959fbd584eeb` |
| `f_run_neutral_02.max.fbx` | `e5336ac7542972c37c26bbbd0d754fc926e17c40bd2cb976dc01489fa2ccbcdd` |
| `m_run_neutral.max.fbx` | `2f5647b86022ddbb702819ce939c7012e3636796fff93d1b979ea716a71dff5f` |
| `m_run_neutral_02.max.fbx` | `b6475d8c5e2a437ef7763798bd485b36640f5ec7d1a11b254f40a5c1d722cad3` |
