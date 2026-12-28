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
| Share of a breath that the ribs and the belly make room for, somebody standing: 63 % and 37 %, in women and in men | Respiratory function through chest wall movements, J. Biomed. Phys. Eng. 14(1):67 (2024), jbpe.sums.ac.ir/article_48938.html, tables 2 to 4 | Licence not confirmed; numbers only | `src/body/breath.ts` |
| Shape, joints, skin weights and pose folds of the learned body | MHR 1.2.2, Meta, github.com/facebookresearch/MHR | Apache 2.0, text and our changes in `docs/licences/mhr.txt` | `src/body/data`, `src/person/bodyTable.ts`, `src/body/skin.ts`, `src/body/folds.ts`, `tools/mhr` |
| Height of the head, chin to crown | 1988 Anthropometric Survey of U.S. Army Personnel, NATICK/TR-89/044, measure H30: men 232.0 mm (8.8, 1,774 people), women 217.6 (8.5, 2,208) | US Government | `src/person/targets.ts` |
| Waist, seat, thigh, upper arm, hip bones, shoulders and sitting height by age, 25 to 85 | NHANES III 1988 to 1994, Vital and Health Statistics series 11 no. 249; what it finds at each age less what our regressions give for that height and weight | US Government, "All material appearing in this report is in the public domain" | `src/person/years.ts` |
| Chest, its depth and calf by age; how much of the waist's gain is depth and how much breadth | ANSUR II, our own regressions on stature, weight and age, 17 to 58 years | US Government, as above | `src/person/years.ts` |
| Muscle lost after 70 | NHANES 1999 to 2004, Vital and Health Statistics series 11 no. 250: lean mass of arms and legs falls from 60 to 79 years to 80 and over by 15 % in men and 11 % in women; the weights by age in no. 249 agree when the share of fat stays | US Government, public domain | `src/person/person.ts` |
| Round of the back, tilt of the pelvis and how far the neck stands ahead of the sacrum, by decade and sex; spread of back (8 degrees) and pelvis (6) among people of one age | Asai and others 2017, Wakayama Spine Study, PMC5460860, standing X-rays | CC BY | `src/person/posture.ts` |
| Round of the back between the fourth and twelfth vertebra of the chest: 33.9 degrees under 40 years, 40.1 from 40 to 60, 47.6 over 60 | review of 34 studies, PMC8268398 | CC BY 4.0 | `src/person/posture.ts` |
| The head falls forward 1.6 degrees a decade, spread 6.6 to 6.8 degrees, seated | Applied Sciences 2024, 14, 8639, doi 10.3390/app14198639 | CC BY 4.0 | `src/person/posture.ts` |
| Slope of the shoulder, length from neck to its tip, girth of the arm at the armpit | 1988 Anthropometric Survey of U.S. Army Personnel, NATICK/TR-89/044, measures D32, 92 and 7, medians: women 25.8 degrees, 144.7 and 289.8 mm, men 26.4 degrees, 150.2 and 334.1 mm | US Government | checks in `docs/body-base.md` |

## Assumptions of our own, not measurements

- Neck and head each take half of what the study measured for both together, because the solver shares a look evenly between them.
- The fat share that comes with a given body mass index in the ANSUR sample (30 % at 25.6 for women, 21 % at 27.7 for men, 1.2 points per unit). ANSUR II does not measure fat.
- The forms of our own in `tools/mhr/forms.ts`: where each one lies and how it fades is drawn by eye from general surface anatomy; how much of it a person gets comes from ANSUR II sizes where the survey has them.
- The least breadth of the trunk above the navel in `src/person/solve.ts` (0.89 of the navel's for women, 1.02 for men) and the closing of thighs less than 24 mm apart: chosen by eye.
- How much each girth moves when fat or muscle departs from that usual share.
- How age and body mass shorten the step, widen the base and lengthen the stance in `src/motion/walk.ts`: the direction follows the literature, the size of each factor is our own.
- Arm swing size, pelvis drop, turn and sway, and the counter-turn of the rib cage in `src/motion/walk.ts`: chosen by eye and by typical textbook values, not fitted to a data set.
- The shapes of the body's cross-sections (`src/body/sections.ts`): drawn from general surface anatomy, not traced or fitted to any image or data set.
- The calf is taken to be widest between 22 % and 38 % of the way from the knee to the ankle, the usual textbook place of the two heads of gastrocnemius.
- The standing hip and shoulder (`src/body/hip.ts`, `src/body/form.ts`): where each named line runs and how deep it is come from general surface anatomy, not from an image or a data set.
- The fold under the buttock is placed 23 mm (men) and 27 mm (women) below the crotch, give or take 5 mm.
- The outline of the chest is drawn a few percent wider than the surveyed bony breadth, for the muscles beside it.
- The raised arm (`src/body/raise.ts`, `src/body/joints.ts`): the usual textbook ratio is one degree of collarbone and shoulder blade for every two of the arm, and ours is less, chosen by eye; how it splits between them, how much the deltoid swells, how far the skin may stretch (twice before mixing, 2.5 on screen) and how round the armpit gets are our own choices. The method is as-rigid-as-possible deformation with smooth rotations (Sorkine and Alexa 2007; Levi and Gotsman 2015), written here from the idea, without their code.
- The breath (`src/body/breath.ts`): 7 ml for each kilogram that the stature stands for is the usual textbook volume of a quiet breath (the weight after Devine 1974). Where on the trunk each shape begins, is largest and ends, and that the front moves most and the back not at all, is our own choice. How many millimetres the skin moves follows from the volume and was not compared with a measured person.
- The amounts of movement listed as our own in `docs/movement.md`, under "Who changes what".
- The years, guessed: chest and calf after 65 (the survey behind them ends at 58), low on the thigh six tenths of what the thigh loses, all the stature lost taken from the trunk, and that a person of 90 is like one of 85.
- Posture, guessed: the added round of 0, 4, 8, 12 and 16 degrees at 40, 55, 65, 75 and 85 lies between the two studies, which measure different vertebrae; that back, pelvis and head vary apart from each other and as much in old people as in young ones; that nobody goes past 1.8 spreads; the spread of the head taken from seated people; how the bend is shared out along the back and the neck.
- The shapes of age in `tools/mhr/age.ts` (belly, its sides, under it, hip bones, seat, front and back of the thigh, calf, cap of the shoulder, chest above and below, under the arm): places and depths drawn by eye. How much of them shows by age, that they show less in lean people and in men, and how far the small of the back is held when the pelvis tips (`YEARS_SHOW` in `src/person/years.ts`): guessed.
- Knees out or in: 500 knees of adults without complaints stand 1.9 degrees bowed in men and 0.8 in women, spread 2.4 and 2.1 (Bellemans and others 2012, Clinical Orthopaedics and Related Research 470, table 1). A degree is taken as 3.7 mm at the knee, and the model's own leg as the middle of both sexes.
- Muscle on the tape: 6.1 kg of fat-free mass came with 501 mm2 more triceps (Bhasin and others 1996, New England Journal of Medicine 335). From that, 2.6 mm of upper arm a kilo, taken as 2 because the fat it replaces goes; chest 3.5 mm by the 9 cm of chest to 3 of arm between elite and novice bodybuilders (Sukwong and others 2022), less the fat again; forearm and calf 1 mm, guessed.
- Guessed, drawn or chosen by eye: every shape in `tools/mhr/bones.ts`, `muscle.ts`, `hang.ts` and `legs.ts`; how strongly lean people show bone and trained ones muscle; that flesh starts to hang at 34.5 % fat in women and 23.5 % in men and hangs more with age; the spread of the calf's height (12 mm), of its shape (4.5 mm) and of the thigh to the front (6 mm); the wrist joint of the model 9 mm under the crease the survey measures from; hands of one size that differ by 2 % in girth.
