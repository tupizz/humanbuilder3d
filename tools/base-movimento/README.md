# Movement learned from real people, beside our own engine

Tadeu chose on 2026-12-27, after film 1: all movement is learned from real people.
Everything here is still outside `src`; it enters when `life-2` and the learned body are joined.
Both sides of every film have the same person, the same learned body, the same camera and normal speed.

| Part | Road | State |
| --- | --- | --- |
| A. Walk, any age (`move-base-2a`) | learned curves of 165 people | beats our engine in ten pairs of ten, for both critics |
| Run | learned curves, 7 people and 17 stretches | preferred in film 1; changed since and not judged again; weak on how people differ |
| B. First step, stop from a walk and from a run, settling (`move-base-2b`) | 16 real pieces of 7 people | done; not judged blind |
| C. Crouch, box, shoulder, one arm | real pieces, hands and feet solved by us | under way |
| D. Stairs | | waits for `life-2` |

## Part A: the walk

Two fresh critics judged five people from the side and the front, 32 moments at 15 a second, with sides shuffled and no names.
Neither saw the other's answer.
Both chose the learned side in all ten pairs: 60 to 78 % sure from the side, 55 to 65 % from the front.
Both noted that the ten are not independent votes, because one kind of walk can be recognised from pair to pair.
In film 1 our engine had won the walk in three rounds.

What changed since then:

- The returning leg swings from the hip, with the measured thigh and knee, instead of following a path of the foot.
- The hips come and go inside each step as the recordings need (`fit.ts`). Thigh and knee are 3.3 degrees from the recordings in the walk (5.1 before) and 4.2 in the run (8.3 before).
- The hand swings against the forearm, learned from 130 people. Head, shoulders and hips turn as much as people do.
- The pelvis tips when a hip gives no more, so a trailing foot stays until it leaves.
- Without an order, a person walks at the speed that people of that age, sex, height and build choose.

One ruler for people and for both sides (`dump.ts`, `rules.py walk`), five people of ours against 110 recorded at the same speeds, medians:

| | Recorded (middle half) | Engine | Learned |
| --- | --- | --- | --- |
| Arm swing at the shoulder, degrees | 27 (21 to 33) | 41 | 28 |
| Elbow after shoulder, ms | 28 (13 to 48) | 50 | 31 |
| Hand against forearm, degrees | 17 (10 to 32) | 2 | 11 |
| Shoulders against hips, degrees | 14 (11 to 17) | 16 | 13 |
| Head nod, turn, roll, degrees | 3.5, 3.6, 3.1 | 0.5, 0.2, 0.2 | 3.2, 3.5, 3.1 |
| Greatest bend of the knee, degrees | 57 (54 to 63) | 66 | 60 |
| Knee as the heel lands, degrees | 8 (5 to 12) | 12 | 12 |
| Lowest ball of the foot in the air, cm | 2.1 (1.9 to 2.4) | 2.0 | 1.6 |
| Feet apart, cm | 8.0 (7 to 10) | 9.9 | 8.8 |

The critics call the feet too narrow and the weight shift too small.
The recordings say 8 cm and 3.7 cm, and ours are 8.8 and 3.5, so I left them.

**What age really shows.** 138 adults, each at the speed they chose; 75 against 45 years with sex, height and build held equal:

- They walk 0.05 m/s slower on a straight line through all ages. The learned speed bends at 55 and gives a person of 75 about 0.10 m/s less than one of 45.
- Steps are 3 cm shorter, shoulders turn 2.4 degrees less against hips, hips turn 2.0 less and the knee bends 2.7 less.
- At the same speed the differences are 1 cm, 2.0, 1.7 and 2.4.
- Lean of the trunk, swing of the shoulder and clearance of the foot show no difference we can trust.

So the data shows little, and nothing was exaggerated by hand. These were healthy people in a laboratory.

**Width of the steps.** From the front our feet seemed to land on one line, and Tadeu's coordinator asked for the width of real people.
137 of them put their ankles 8.6 cm apart (median; 1.9 to 16.1 cm holds 96 % of the steps), and 0.8 % of their steps cross.
Ours are 8.3 cm apart (3.5 to 14.3) and none crosses, so the plan of the steps stays.
The front camera was turned by 8 degrees, which moves the far foot 4 cm towards the near one. It now looks straight.
Width hardly grows with age (0.4 cm in 20 years) or weight (0.3 cm for 5 points of BMI), and both are within the error.
Apart from speed, people past 55 sway a little more, stand on both feet 12 ms longer in 20 years and turn the toes out 2.4 degrees more; heavy people differ in nothing we can trust.

## Part B: first step, stop and settling

Sixteen pieces: five first steps, five stops from a walk and six from a run, of seven people in the Carnegie Mellon archive.
A person takes the next of the pieces nearest to the speed, so nobody stops twice alike, and a piece is mirrored when the other foot leads.

- A stop ends with the small sway that was recorded and then goes over into `atEase`. The body stands still at the end, 5 to 6 degrees off in the ankles.
- What the body did before a change dies away in 0.45 s, with its place and its speed, so there is no jump.
- From standing, the foot that carries less goes first, and the learned walk takes over as a foot lands.

**How far a piece can be bent.** Times the recorded speed, on a man of 1.78 m, with feet sliding 7 mm at most and nothing above 60 g:

| | Clean | In m/s | What breaks beyond |
| --- | --- | --- | --- |
| First steps | 0.6 to 1.2 | 0.6 to 1.6 | a toe sinks 12 mm at 1.3 |
| Stop from a walk | 0.6 to 1.35 | 0.55 to 1.4 | a toe sinks 8 to 15 mm |
| Stop from a run | 0.85 to 1.2 | recorded at 1.8 to 5.0 | slides 29 to 60 mm, or snaps at 66 to 91 g |

## How it works

Our engine still decides where and when each foot lands, how the centre of mass travels and where the person is going.
`learned.ts` reads speed, age, weight, height and sex, and gives the pelvis, trunk, head, arms, wrists, roll of the planted foot and swing of the leg.
Our solver joins the two, so a planted foot stays where the engine put it.
Each person gets a steady draw of ten ways in which measured people differ.
The left differs from the right by what 135 people showed, and each step differs from the one before by real strides, replayed in the order they were walked.
The run has neither yet: too few strides.
`pieces.ts` switches between the learned gait and the pieces of `piece.ts`, and one place turns either into a pose.

## What it needs in the engine

- In `src/motion`: a file for the curves, one for the pieces, and `tick` split in two, so that the plan of the steps runs without the old pose.
- What stays: steps, centre of mass, directions, stairs, balance, `planted`, the solver and the joint limits.
- What goes: the formulas for the angles of pelvis, trunk, arms and swing foot in walk and run.
- After a stop our person walks on with a first step of the recordings. A run still starts as the engine does it.

## Checks of rule 7

`checks.ts` runs them on five people (1.50 m, 1.78 m, 2.00 m, 45 % fat, 75 years), during the changes too.
`checks.ts broken` breaks the movement on purpose in nine ways, and every one is caught.
Worst value of the learned side, on the learned body with its shoe:

| | Wanted | First steps, walk, stop, walking on | Walk, turning | Run and its stop | Between walk and run | Run, turning |
| --- | --- | --- | --- | --- | --- | --- |
| Planted foot slides, mm | 5, turning 8 | **7** (1.78 m) | **14** (1.50 m) | **6** (75 years) | **10** | **68** |
| Foot under the floor, mm | 3 | **6** (1.50 m) | 0 | **5** (2.00 m) | 2 | **12** |
| Trailing foot leaves its place, mm | 15 | 3 | 4 | 4 | 5 | **50** |
| Snap, g | 60 | 35 | 39 | 50 | 50 | **139** |
| Joint speed against the fastest measured | 1.5 | **1.8** (knee, 1.50 m) | **2.3** | 1.5 | **1.7** | **2.3** |
| Limb inside the body, mm | 5 | 0 | 0 | 0 | 4 | **60** |
| Over a joint limit | 0 | 0 | 0 | 0 | 0 | 0 |
| Seam of the cycle, degrees | 1 | | | 0.7 | | |

- Turning while running fails in our engine as well (65 mm on the man of 1.78 m, measured on the older body): its plan crosses the legs. The plan belongs to `src/motion`.
- A joint reverses for a single frame up to 8 times in a stretch, mostly the knee as it straightens. The rule wants none.
- The walk has no cycle to join: every stride differs. The measure was not made for it.
- Forearm in the body at 45 % fat: 28 mm in film 1, 0 now.

| Cost | |
| --- | --- |
| Curves | 99 kB |
| The pieces | 200 kB, with those of part C |
| One tick | not measured again since film 1, when it was 1.6 ms with the engine underneath |

**No phone was measured.**
Limbs are measured with capsules around the bones, not with the skin.

## Licences

| Data | Used for | Licence on the source page, read on 2026-12-27 |
| --- | --- | --- |
| [Van Criekinge 2023](https://springernature.figshare.com/articles/dataset/24192480), 138 adults | Walk | "CC0" |
| [Lencioni 2019](https://doi.org/10.6084/m9.figshare.c.4494755.v1), 28 adults used | Walk at other speeds | "CC0" |
| [CMU](http://mocap.cs.cmu.edu), 7 people for the run and 7 for the pieces | Run, first steps, stops | "You may include this data in commercially-sold products, but you may not resell this data directly, even in converted form." |

CMU did not answer, so I read its page in the 2025 copy at web.archive.org.
We may ship the stop inside the product, but must not offer it as a file of movement for sale.
They ask for this line: "The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217."
Left out: LAFAN1, AMASS and Human3.6M (not commercial), MOPED25 (unclear), the CMU copy at 4TU (non-commercial).

## Limits

- Walk: adults of 20 to 86, 48 to 157 kg, 1.42 to 1.92 m, barefoot, in a laboratory. No children, and nobody of 2.00 m: there the nearest measured person is used.
- Run, first steps and stops: 7 people for the run and 7 for the pieces, of Carnegie Mellon's archive, which gives no ages or weights. An old or heavy person runs like them.
- Markers sit on the skin. I took back 10 degrees at the elbow and 2 to 8 at the shoulder, tipped the pelvis by 3 to 4 and stood the walking trunk up by 2. Part of that is by eye.
- The amplitudes were matched on five people of ours, the same five as in the table above. Another five were not tried.
- The hand is learned for the walk only. In the run the archive has it for two people and they disagree, so the wrist stays quiet.
- The engine under both sides is `life-1`, without the later repairs.

## What still looks wrong

- Walk: the knee lands 4 degrees too bent, and fingers keep one spread pose.
- Walk: a heavy man lands as lightly as a slim one, say both critics.
- Run: hands meet in front of the body, and the ball of the foot passes lower than in the recordings (4 cm against 11, from 3 people).
- After the settling a person stands without moving at all. Waiting belongs to `life`.
- First steps on the person of 1.50 m: the knee turns faster than anyone measured.
- A person of 75 stops with the vigour of the younger people in the archive.

## Run again

Run Python with `-I -B`; it needs numpy and scipy, and `MOTION_DATA` with the folder of the recordings.
`get_cmu.py`, then `learn.py` (9 s) and `pieces.py`, then `film.ts <scene>`, `film.ts --join`, `checks.ts <person>`, `checks.ts broken`, `dump.ts` with `rules.py walk`, `legs.ts` and `fit.ts`.
`body.ts` takes the learned body and its shoe from `tools/preview/subjects/learned.ts`.
