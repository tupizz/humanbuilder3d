# Movement learned from real people, beside our own engine

Chosen on 2026-12-27, after film 1: all movement is learned from real people.
Since `move-real-1` the walk, the run, the first steps and the stops live in `src/motion/real` and the page moves on them, and since `move-real-2` crouch and stairs too.
What is here learns the curves, checks them and films them.
Lifting and picking up are in `src/motion/real` as well, with no button in the page yet; the box onto the shoulder is only shown here.
Both sides of every film have the same person, the same learned body, the same camera and normal speed.

| Part | Road | State |
| --- | --- | --- |
| A. Walk, any age (`move-base-2a`) | learned curves of 165 people | beats our engine in ten pairs of ten, for both critics |
| Run | learned curves, 7 people and 15 stretches | preferred in film 1; changed since and not judged again; weak on how people differ |
| B. First step, stop from a walk and from a run, settling (`move-base-2b`) | 14 real pieces | in the page |
| C. Crouch, box, shoulder, one arm (`move-base-2c`) | 7 real pieces of 5 people, hands and feet solved by us; the way onto the shoulder is our own | crouch in the page |
| D. Stairs (`move-base-2d`) | learned curves, 22 people each way | in the page |

## Part A: the walk

Two fresh critics judged five people from the side and the front, 32 moments at 15 a second, with sides shuffled and no names.
Neither saw the other's answer.
Both chose the learned side in all ten pairs: 60 to 78 % sure from the side, 55 to 65 % from the front.
Both noted that the ten are not independent votes, because one kind of walk can be recognised from pair to pair.
In film 1 our engine had won the walk in three rounds.

What changed since then:

- The returning leg swings from the hip, with the measured thigh and knee, instead of following a path of the foot.
- `fit.ts` sets how high and how far ahead the hips are. Until `move-real-1` it also let them come and go inside each step, which bent the knee well and made the body fastest where people are slowest. That part is gone, and thigh and knee are 0.2 degrees further from the recordings for it.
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

**Width of the steps.** From the front our feet seemed to land on one line, and the coordinator asked for the width of real people.
137 of them put their ankles 8.6 cm apart (median; 1.9 to 16.1 cm holds 96 % of the steps), and 0.8 % of their steps cross.
Ours are 8.3 cm apart (3.5 to 14.3) and none crosses, so the plan of the steps stays.
The front camera was turned by 8 degrees, which moves the far foot 4 cm towards the near one. It now looks straight.
Width hardly grows with age (0.4 cm in 20 years) or weight (0.3 cm for 5 points of BMI), and both are within the error.
Apart from speed, people past 55 sway a little more, stand on both feet 12 ms longer in 20 years and turn the toes out 2.4 degrees more; heavy people differ in nothing we can trust.

## Part B: first step, stop and settling

Fourteen pieces: five first steps, five stops from a walk and four from a run, of the Carnegie Mellon archive.
A person takes the next of the pieces nearest to the speed, so nobody stops twice alike, and a piece is mirrored when the other foot leads.

- A stop ends with the small sway that was recorded and then goes over into the person's own rest.
- What the body did before a change dies away in 0.45 s, with its place and its speed, so there is no jump.
- From standing, the foot that carries less goes first, and the learned walk takes over as a foot lands.

**How far a piece can be bent.** Times the recorded speed, on a man of 1.78 m, with feet sliding 7 mm at most and nothing above 60 g:

| | Clean | In m/s | What breaks beyond |
| --- | --- | --- | --- |
| First steps | 0.6 to 1.2 | 0.6 to 1.6 | a toe sinks 12 mm at 1.3 |
| Stop from a walk | 0.6 to 1.35 | 0.55 to 1.4 | a toe sinks 8 to 15 mm |
| Stop from a run | 0.85 to 1.2 | recorded at 1.8 to 5.0 | slides 29 to 60 mm, or snaps at 66 to 91 g |

## The run, corrected

Until `move-base-2d` the body of a run hurried and braked inside every step: its centre of mass changed speed by 73 % of the speed, and by half of it with both feet in the air, where nothing can push.
The cause was ours: the hips came and went against the plan to make hip and knee bend as recorded.
Now the centre of mass is thrown by the foot on the floor and falls freely until the next one lands, and only its height at leaving and landing comes from the recordings.
In the change from walk to run the body leapt ahead for the same reason; the hips now move ahead over most of a second.

`forward.py` measures one step of the seven people and of our five bodies by the same sums, at 3.1 m/s (people: 2.6 to 4.1). Medians, and the range of the people:

| | People | Engine | Learned |
| --- | --- | --- | --- |
| Speed of the centre of mass changes by, % | 10 (7 to 10) | 7 | 8 |
| The same with both feet in the air, % | 1.2 (1.0 to 2.6) | 0.2 | 0.9 |
| It falls at, g | 1.0 (0.7 to 1.1) | **-0.2** | 1.0 |
| It goes up and down by, cm | 8.4 (6.7 to 11.2) | **4.3** | 8.9 |
| Head goes up and down by, cm | 8.8 (6.7 to 11.4) | **5.9** | 9.2 |
| Foot ahead of it at landing, cm | 21 (15 to 36) | 29 | 20 |
| Foot behind it at leaving, cm | 43 (32 to 50) | 36 | 43 |
| Ankle above the floor as it passes the other leg, cm | 14 (13 to 21) | 17 | 16 |
| Ball of that foot, cm | 11 (9 to 17) | **8** | **8** |
| Knee bends to, degrees | 107 (85 to 119) | 110 | 98 |

- The ball of the foot passes 1 cm below the lowest person. Our ankle is where theirs is; our foot in its shoe has 17 cm from ankle to ball, their markers 12.5.
- One person's trials read the foot upside down in mid-swing in three strides of four. Those strides are left out.
- `rules.ts` holds a flight to both: speed within 5 % and a fall within 0.3 g of free. The run before this correction fails it with 44 % and 0.7 g. Our engine fails the fall.

## Part C: crouch, box, something light

Seven pieces of five people: two crouches, four lifts and one pick with one hand.
The recording gives the body, its timing and its weight.
Feet and hands are ours: the feet stay on their prints, the hands stay on the thing, and the body goes as deep as those hands need.
In a crouch without a thing the heels stay within 7 degrees of the floor at the lowest, the hands go to the thighs, the weight stays over the feet, and the feet stay where they are.
To lift a box from a wider stance they are still set by one step each before it.
The two who were recorded sit lower, with arms that hang; our ankles do not bend that far, so the hips stay higher and further back.

**Measured before the first pose.** Duration is 5 to 95 % of the way of the shoulders, lean is the trunk from upright, height of the hips in leg lengths.

| | Down, s | Low, s | Up, s | Lean, degrees | Hips |
| --- | --- | --- | --- | --- | --- |
| Crouch, 2 people | 0.52 to 0.63 | 0.18 to 0.20 | 0.65 to 0.70 | 25 to 29 | 0.24 to 0.26 |
| Box, mostly with the back, 6 lifts of 1 person | 0.32 to 0.40 | 0.13 to 0.20 | 0.32 to 0.40 | 88 to 96 | 0.91 to 0.95 |
| Box, mostly with the legs, 4 lifts of the same person | 0.32 to 0.40 | 0.13 to 0.18 | 0.35 to 0.40 | 39 to 43 | 0.46 to 0.52 |
| Box, legs and back, 1 lift of another person | 1.07 | 0.73 | 0.85 | 80 | 0.53 |
| Something light, one arm, 3 picks of 1 person | 0.72 to 0.77 | 0.22 to 0.28 | 0.70 to 0.82 | 89 to 99 | 0.94 |

What studies say, for comparison:

- [von Arx 2021](https://doi.org/10.3389/fbioe.2021.769117), 30 people and a box of 15 kg: a lift as they liked took 4.6 s, with the knees 4.9 s, with the back 5.9 s. That is the whole task, so our recorded lifts are quick ones.
- Burgess-Limerick 1995, 39 people: left to themselves, people lift between stoop and squat, and nobody did either in its pure form.
- AndyData-lab-onePerson, five of its people taking loads from shelves: trunk 45 to 80 degrees with nearly straight legs, hands 0.13 to 0.30 m apart.
- I found no study with the times of a box going from the floor to the shoulder, nor of the pick on one leg.

How it is fitted:

- The box stands ahead of the toes, where shins, knees and belly leave room for it and for the forearms. Its way up is planned with the same body, and arms that would be too long pull it closer.
- Weight of person and box together stays over the feet. A heavy box slows the way up, by at most 60 %: **that number is a guess.**
- `squat.ts` solves the leg exactly, because the solver of the engine lost the foot by 14 cm in a deep squat.
- `hand.ts` turns the hand by the bones of the learned body. `handLayout` in `src` is 16 degrees off there.
- **The box onto the shoulder is our own movement.** Nothing I may use shows it. It starts from the measured lift, and its times and path (`HOIST` in `src/motion/real/acting.ts`) were searched until hands, face and shoulder agreed with the box.

**Checked on five people**, four lifts, two boxes (32 x 24 x 24 cm with 4 kg, 46 x 34 x 34 cm with 15 kg), the skin itself against the box. `checks-acts.ts broken` breaks a lift in eight ways, and every one is caught.
Worst values; the woman of 1.50 m is on her own because the big box is too big for her:

| | Lift, 4 kg | Lift, 15 kg | Shoulder, 4 kg | Shoulder, 15 kg | 1.50 m, shoulder, 15 kg |
| --- | --- | --- | --- | --- | --- |
| Hand inside the box, mm | 2 | 6 | 11 | 13 | 26 |
| Face, forearm or trunk inside the box, mm | 0 | 0 | 8 | 27 | 32 |
| Hand off the box while it holds, mm | 2 | 3 | 12 | 24 | 28 |
| Planted foot slides, mm | 0 | 0 | 0 | 0 | 0 |
| Snap, g | 22 | 22 | 22 | 22 | 32 |
| Joint speed against the fastest measured in a run | 1.1 | 1.0 | 1.2 | 1.2 | 1.3 |
| Weight outside the feet, mm | 0 | 0 | 0 | 0 | 0 |

- **"Never lets go and never goes through" holds for the lift, not yet for the big box on the way to the shoulder:** the right forearm goes up to 27 mm into it for about a third of a second.
- On the way to the shoulder the right palm slides 20 to 32 cm along the box on purpose, from its side to the lower corner.
- Crouch: feet slide 2 mm at most, and no forearm in a thigh. Something light: the fingers close 13 mm into the ball.

## Part D: stairs

`stairs.py` learns going up from 22 people (87 of 92 recordings could be read) and going down from 22 (79 of 79), all from the walk's second source, Lencioni 2019.
Their staircase has two steps, so nobody takes a steady stride on it.
While one foot stands on the first step, though, the other goes from the floor to the second one, or back: one whole step of a longer flight.
A cycle here is that step and its mirror image, made to meet; the way from the floor and onto the landing is blended by us.

| | Up | Down |
| --- | --- | --- |
| Riser of the recordings, cm | 17 | 17 |
| Tread, cm | 41 | 45 |
| Seconds a step | 0.94 ± 0.08 | 0.78 ± 0.10 |

- Legs, pelvis, trunk and arms are learned. The recordings have no head, so the engine still says where the eyes look.
- Where each foot lands and how fast the person climbs stay with the engine: 76 steps a minute up and 93 down (PMC6897988), against 64 and 78 on this short staircase.
- Our treads are 29 cm and theirs 41 to 44, so a foot is kept out of the edges by `clearEdges`, and does not go as far past its place as theirs did.
- On the way down 55 % of the swinging leg comes from Reznick et al. (2021), who measured a common flight: on deep treads the thigh rises higher, and on ours that looked like climbing a step that is not there.
- On the way up the hips rise from the moment a foot lands, as recorded: 0.985 of the leg over the ankle at the highest against 0.987, with the knee at 17 to 20 degrees against 17 to 18 (`man`, median of the 22 people).
- Between the level and the stairs the body takes 0.45 s to change from one way to the other. In half of that the hips sprang up to 12 cm onto the landing.
- The arms swing by as much as the middle person's, 9 degrees at shoulder and elbow. The mean of all of them swings less, because they are not in time with each other.
- The last foot down has no recording of its own: it goes out past the edge first and then down, by a rule of ours.

`checks-stairs.ts` judges five people by the rules of `src/motion/rules.ts`: from standing and from walking, up and down, onto the landing, steps of 20 cm and a kerb of 14 cm.
`checks-stairs.ts broken` breaks it in eight ways, and every one is caught.
Worst values of the five people in each stretch:

| Stretch | Planted foot slides, mm | Sinks, mm | Jolt, g | Trembles |
| --- | --- | --- | --- | --- |
| stand to stairs up | 1.0 | 0.0 | 17 | 0 |
| stairs up | 0.3 | 0.0 | 42 | 2 |
| the top, to a stand | 0.4 | 0.0 | 42 | 0 |
| stand to stairs down | 0.9 | 0.0 | 18 | 0 |
| stairs down | 0.6 | 0.0 | 12 | 0 |
| the foot, to a stand | 0.9 | 0.0 | 41 | 0 |
| walk to stairs up | 0.5 | 0.0 | 39 | 1 |
| walks on at the top | 1.1 | 0.0 | 40 | 1 |
| walk to stairs down | 0.9 | 0.0 | 19 | 1 |
| steps of 20 cm, up | 0.9 | 0.0 | 43 | 0 |
| steps of 20 cm, down | 0.8 | 0.7 | 54 | 1 |
| a kerb, up | 1.0 | 0.0 | 39 | 1 |
| a kerb, down | 0.8 | 0.0 | 32 | 0 |

What it still fails is a tick or two of trembling in a knee, in 12 of the 65 stretches.

## How it works

Our engine still decides where and when each foot lands, how the centre of mass travels and where the person is going.
`src/motion/real/learned.ts` reads speed, age, weight, height and sex, and gives the pelvis, trunk, head, arms, wrists, roll of the planted foot and swing of the leg.
Our solver joins the two, so a planted foot stays where the engine put it.
Each person gets a steady draw of ten ways in which measured people differ.
The left differs from the right by what 135 people showed, and each step differs from the one before by real strides, replayed in the order they were walked.
They get 45 % of the recorded unevenness, and 20 % of it in how long a foot stands, because the planner adds its own.
A foot then leaves the floor about 10 ms earlier or later than a stride before, as in the recordings.
The largest difference between two strides in eight seconds is 28 to 36 mm and 6.5 to 10.4 degrees over the five people (66 mm and 10 degrees hold 95 of 100 recorded pairs).
The run has neither yet: too few strides.
`src/motion/real/people.ts` switches between the learned gait and the pieces of `piece.ts` beside it, and one place turns either into a pose.

## What the engine still does

- `mover.ts` plans a tick without solving a body, so a learned gait costs one body and not two.
- Steps, centre of mass, directions, balance, the planted foot, the solver and the joint limits stay with it.
- It also makes the whole body wherever nothing is learned yet: standing and turning on the spot. Over the change the learned body fades into it in 0.35 s.
- Joints: the neck is not held to `LIMITS` by the solver (27 degrees too far in a deep stoop before I limited the look), `arm.abd` stops at -20 also with a raised arm, so no hand reaches across the chest, and `fist` cannot go below 0.
- After a stop our person walks on with a first step of the recordings. A run out of standing still starts as the engine does it.

## Checks of rule 7

`checks.ts` runs them on five people (1.50 m, 1.78 m, 2.00 m, 45 % fat, 75 years), during the changes too.
`checks.ts broken` breaks the movement on purpose in nine ways, and every one is caught.
Worst value of the learned side, on the body of `body-real-1d`. The feet slide less than on the older body (7 mm) and nothing new passes a limit:

| | Wanted | First steps, walk, stop, walking on | Walk, turning | Run and its stop | Between walk and run | Run, turning |
| --- | --- | --- | --- | --- | --- | --- |
| Planted foot slides, mm | 5, turning 8 | 4 | 7 | **10** (1.50 m, one tick) | 5 | **109** |
| Foot under the floor, mm | 3 | **6** (1.50 m) | 0 | **5** (1.50 m) | 0 | **9** |
| Trailing foot leaves its place, mm | 15 | 1 | 3 | 3 | 3 | **110** |
| Snap, g | 60 | 22 | 33 | 32 | 36 | **192** |
| Joint speed against the fastest measured | 1.5 | **1.8** (knee, 1.50 m) | **2.0** | 1.2 | 1.3 | **2.7** |
| Limb inside the body, mm | 5 | 1 | 0 | 0 | 3 | **60** |
| Over a joint limit | 0 | 0 | 0 | 0 | 0 | 0 |
| Seam of the cycle, degrees | 1 | | | 1.0 | | |

- Turning while running fails in our engine as well (65 mm on the man of 1.78 m, measured on the older body): its plan crosses the legs. The plan belongs to `src/motion`.
- A joint reverses for a single frame up to twice in a stretch, 8 times before the run was corrected. The rule wants none.
- The walk has no cycle to join: every stride differs, as in people.
- The engine and the learned movement by the rules of `src/motion/rules.ts`, side by side, and what real people do against the same rules: `docs/movement.md`.
- Forearm in the body at 45 % fat: 28 mm in film 1, 0 now.

| Cost | |
| --- | --- |
| Compressed, when somebody first moves | 76 kB |
| The first stairs, the first crouch | 6 kB and 34 kB more |
| One tick | not measured again since film 1, when it was 1.6 ms with the engine underneath |

**No phone was measured.**
Limbs are measured with capsules around the bones, not with the skin.

## Licences

| Data | Used for | Licence on the source page, read on 2026-12-27 |
| --- | --- | --- |
| [Van Criekinge 2023](https://springernature.figshare.com/articles/dataset/24192480), 138 adults | Walk | "CC0" |
| [Lencioni 2019](https://doi.org/10.6084/m9.figshare.c.4494755.v1), 28 adults used in the walk, 22 on the stairs | Walk at other speeds, stairs | "CC0" |
| [CMU](http://mocap.cs.cmu.edu), 7 people for the run, 7 for the first steps and stops, 5 for part C | Run, first steps, stops, crouch, box, something light | "You may include this data in commercially-sold products, but you may not resell this data directly, even in converted form." |
| [AndyData-lab-onePerson](https://zenodo.org/records/3254403), 5 of its people, by Pauline Maurice, Adrien Malaisé, Serena Ivaldi, Olivier Rochel, Clélie Amiot, Nicolas Paris, Guy-Junior Richard and Lars Fritzsche | Only measured, to compare the lifts; nothing of it is shipped | CC BY 4.0 |

CMU did not answer, so its pages were read in the copies of web.archive.org.
What comes from it lies in files that hold nothing else, `run.json`, `steps.json` and `acts.json` in `src/motion/real/data`.
Its terms, the line it asks for and what we changed are beside them in `LICENSE-CMU.txt`.
They may travel inside a product and be copied for free, but nobody may sell them as movement.
Left out: LAFAN1, AMASS and Human3.6M (not commercial), MOPED25 (unclear), the CMU copy at 4TU (non-commercial).

## Limits

- Walk: adults of 20 to 86, 48 to 157 kg, 1.42 to 1.92 m, barefoot, in a laboratory. No children, and nobody of 2.00 m: there the nearest measured person is used.
- Run, first steps and stops: 7 people for the run and 7 for the pieces, of Carnegie Mellon's archive, which gives no ages or weights. An old or heavy person runs like them.
- Markers sit on the skin. I took back 10 degrees at the elbow and 2 to 8 at the shoulder, tipped the pelvis by 3 to 4 and stood the walking trunk up by 2. Part of that is by eye.
- The amplitudes were matched on five people of ours, the same five as in the table above. Another five were not tried.
- The hand is learned for the walk only. In the run the archive has it for two people and they disagree, so the wrist stays quiet.
- Lifts, crouch and pick: five people in all, one of them for most lifts, slim as far as the skeleton shows. Everybody of ours moves like them.
- Stairs: one staircase of two steps with deep treads, and no head. Age changes nothing in our curves there, because 20 people are too few to say how.
- The box on the shoulder has no recording and no study behind it. Its times are ours, found by a search.
- The weight of a box changes only the pace, the lean and the balance; no muscle or joint load is computed.

## What still looks wrong

- Walk: the knee lands 4 degrees too bent, and fingers keep one spread pose.
- Walk: a heavy man lands as lightly as a slim one, say both critics.
- Run: hands meet in front of the body, and the first running step out of a walk is short, as the engine plans it.
- After the settling a person stands without moving at all. Waiting belongs to `life`.
- First steps on the person of 1.50 m: the knee turns faster than anyone measured.
- A person of 75 stops with the vigour of the younger people in the archive,.
- Box on the shoulder: the chest hardly gives under 15 kg, and the head tips aside like a hinge.
- Something light: one leg rises straight behind, as that one person did it; most people would bend a knee.
- Stairs, down: on the last step the thigh rises to 43 degrees, more than on the others.
- Fingers lie flat on a box, because `fist` in `src` cannot open them backwards.

## Run again

Run Python with `-I -B`; it needs numpy and scipy, and `MOTION_DATA` with the folder of the recordings.
`get_cmu.py`, then `learn.py` (9 s), `pieces.py` and `stairs.py`, then `film.ts <scene>`, `film.ts --join`, `checks.ts <person>`, `checks.ts broken`, `checks-acts.ts <person>`, `checks-acts.ts broken`, `checks-stairs.ts <person>`, `checks-stairs.ts broken`, `judged.ts <person>` and `judged.ts table`, `raw.py`, `sheet.py`, `leave.py`, `armstairs.py`, `lap.ts`, `dressed.ts <who> <film.mp4>`, `cost.ts`, `dump.ts` with `rules.py walk`, `legs.ts` and `fit.ts`; `dump.ts run learned 3.2` with `forward.py 3.2`.
`body.ts` takes the learned body and its shoe from `tools/preview/subjects/learned.ts`.
