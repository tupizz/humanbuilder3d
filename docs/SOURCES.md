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

## Assumptions of our own, not measurements

- Neck and head each take half of what the study measured for both together, because the solver shares a look evenly between them.
- The fat share that comes with a given body mass index in the ANSUR sample (30 % at 25.6 for women, 21 % at 27.7 for men, 1.2 points per unit). ANSUR II does not measure fat.
- How much each girth moves when fat or muscle departs from that usual share.
- The amounts of movement listed as our own in `docs/movement.md`, under "Who changes what".
