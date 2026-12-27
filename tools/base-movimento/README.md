# Movement learned from real people, beside our own engine

Film 1: run to stop, walk from the side and the front, three ages together, run from the side and the front.
Both sides have the same person, the same learned body, the same camera and normal speed.
Nothing in `src` changed.
Section 1 of `docs/contract.md` forbids recorded clips in the product, so Tadeu chooses first.

My advice: take the learned run and the real stop, and keep our own walk for now.
A blind critic preferred our walk by a little in all three rounds, although the learned legs are closer to the measured ones.

| Action | Road | Why |
| --- | --- | --- |
| Run to stop | C, one real piece of 1.7 s | Won every round; it happens once and has no cycle to learn |
| Run | B, learned curves | Won the last round; only 7 people and 17 stretches, so it is weak on how people differ |
| Walk, at any age | A for now | Nearly a draw; what the data adds is one leg unlike the other and steps that vary |
| Stairs, crouch, box, one arm | not done | They wait for his answer; stairs also wait for `life-2` |

## The blind critic

Each round had a fresh critic, no names and shuffled sides.
The critics saw strips of 24 stills, not the film, so rhythm was hardly judged.
I corrected the learned side after rounds 1 and 2, so only round 3 is about this film, and nobody has repeated it.

| Preferred, and how sure | Round 1 | Round 2 | Round 3 |
| --- | --- | --- | --- |
| Run to stop | learned 68 % | learned 62 % | learned 60 % |
| Walk, side | engine 66 % | engine 80 % | engine 65 % |
| Walk, front | engine 56 % | engine 57 % | engine 55 % |
| Three ages | engine 60 % | learned 55 % | engine 55 % |
| Run, side | engine 62 % | engine 77 % | learned 68 % |
| Run, front | engine 55 % | engine 68 % | learned 60 % |

Against the cycles of other laboratories that `src/motion/curves.ts` already carries (`legs.ts`), root mean square in degrees:

| | Thigh | Knee | Ankle |
| --- | --- | --- | --- |
| Walk, engine | 4.5 | 8.2 | 5.5 |
| Walk, learned | 2.8 | 7.6 | 3.8 |
| Run, engine | 5.8 | 9.8 | 7.9 |
| Run, learned | 4.7 | 9.3 | 10.1 |

## How it works

Our engine still decides where and when each foot lands, how the centre of mass travels and where the person is going.
`learned.ts` reads speed, age, weight, height and sex, and gives the pelvis, trunk, head, arms, roll of the foot and path of the swing.
Our solver joins the two, so a planted foot stays where the engine put it.
Each person gets a steady draw of ten ways in which measured people differ.
The left differs from the right by what 135 people showed, and each step differs from the one before by real strides, replayed in the order they were walked.
The run has neither yet: too few strides.
`pieces.ts` starts the stop when a foot lands and keeps the speed the body had; the piece is mirrored when the other foot lands first.

## What it needs in the engine

- In `src/motion`: a file for the curves, one for the pieces, and `tick` split in two, so that the plan of the steps runs without the old pose.
- What stays: steps, centre of mass, directions, stairs, balance, `planted`, the solver and the joint limits.
- What goes: the formulas for the angles of pelvis, trunk, arms and swing foot in walk and run.
- After a stop the proof only stands there. Walking on again needs the engine to take the state back.

## Numbers

Five people (1.50 m, 1.78 m, 2.00 m, 45 % fat, 75 years), each walking, running, stopping and turning. The worst value of all of them:

| | Engine | Learned |
| --- | --- | --- |
| Planted foot slides, straight on | 4 mm | 5 mm |
| Planted foot slides, turning | 8 mm | 6 mm |
| Sole under the floor | 0 mm | 0 mm |
| Trailing foot leaves its place early | 35 mm | 55 mm |
| Arm or leg inside the body | 2 mm | 28 mm (forearm, 45 % fat, running, 2 % of the time) |
| Hardest snap of a joint, change of acceleration in one tick | 274 g (2.00 m, running) | 55 g |

| Cost | |
| --- | --- |
| Curves | 99 kB, 32 kB zipped |
| The stop | 13 kB, 5 kB zipped |
| New person | 2.5 ms, engine included (engine alone 3.4 ms; the two are equal within the noise) |
| One tick | 1.6 ms, of which 1.0 ms is the engine underneath, solved twice |

Times are medians in Node on one core of a shared Mac. **No phone was measured.**
Limbs are measured with capsules around the bones, not with the skin.

## Licences

| Data | Used for | Licence on the source page, read on 2026-12-27 |
| --- | --- | --- |
| [Van Criekinge 2023](https://springernature.figshare.com/articles/dataset/24192480), 138 adults | Walk | "CC0" |
| [Lencioni 2019](https://doi.org/10.6084/m9.figshare.c.4494755.v1), 28 adults used | Walk at other speeds | "CC0" |
| [CMU](http://mocap.cs.cmu.edu), 7 people used | Run, stop | "You may include this data in commercially-sold products, but you may not resell this data directly, even in converted form." |

CMU did not answer, so I read its page in the 2025 copy at web.archive.org.
We may ship the stop inside the product, but must not offer it as a file of movement for sale.
They ask for this line: "The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217."
Left out: LAFAN1, AMASS and Human3.6M (not commercial), MOPED25 (unclear), the CMU copy at 4TU (non-commercial).

## Limits

- Walk: adults of 20 to 86, 48 to 157 kg, 1.42 to 1.92 m, barefoot, in a laboratory. No children, and nobody of 2.00 m: there the nearest measured person is used.
- Run and stop: 7 people of Carnegie Mellon's archive, which gives no ages or weights. An old or heavy person runs like them.
- Markers sit on the skin. I took back 10 degrees at the elbow and 2 to 8 at the shoulder, tipped the pelvis by 3 to 4 and stood the walking trunk up by 2. Part of that is by eye.
- The hips sit 5 % of the leg further ahead in the walk and 12 % in the run than our plan puts them, fitted to the thighs and knees of the recordings (`fit.ts`).
- The engine under both sides is `life-1`, without the later repairs.

## What still looks wrong

- Learned walk: small arm swing and a swing foot that passes low.
- Learned run: elbows high behind, hands that meet in front of the body, little time in the air.
- The stop goes from the last braking step to feet together at once, with no sway afterwards.
- A person of 75 hardly looks older than one of 45, on either side.
- Both sides: stiff spread fingers, a head that never moves on its own and a rigid trunk.

## Run again

Run Python with `-I -B`; it needs numpy and scipy, and `MOTION_DATA` with the folder of the recordings.
`get_cmu.py`, then `learn.py` (9 s) and `pieces.py`, then `film.ts <scene>`, `film.ts --join`, `measure.ts`, `legs.ts` and `fit.ts`.
`body.ts` reads the learned body from `out/base-movimento/corpo`: the scripts of tag `body-base-1`, and `probe/` of the plan of the learned body.
