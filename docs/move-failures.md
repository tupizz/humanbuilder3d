# What fails on the page, and what fails in the old engine

The list of known failures held 260 names at the tag `body-real-2c`.
It was recorded on the old engine alone.
The page no longer moves by it: it plays measured movement, and asks the engine for footsteps, balance and whatever has not been measured.
Here the same checks judge both, with the same people and the same orders.
The limits are the same too, but for the joints of walk and run: the page is held to the band of the recorded people and the old engine to the published one. `src/motion/joints.test.ts` says why.
The first lines of `tools/move-table.ts` say how to write this file again.

"Passes" means within the limits of today: some of them now come from recordings of people, and `src/motion/safety.test.ts` and `src/motion/rules.ts` say which.
"Not asked" means the check had nothing to judge: a fall is only measured when both feet are off the floor.
Some names of the list pass in the old engine too by now: it was repaired after that tag, and the body and some limits changed.
A test stops at its first miss, so a number can hide a second one behind it.
Everything was measured on a computer, and nothing on a phone.

| kind | names | fail on the page | fail in the old engine | only on the page |
| --- | ---: | ---: | ---: | ---: |
| Trembles | 56 | 0 | 55 | 0 |
| Leaves its place, slides or sinks | 27 | 0 | 7 | 0 |
| The floor only pushes, and from under the feet | 42 | 0 | 24 | 0 |
| Falls as a body falls, with both feet off the floor | 20 | 0 | 12 | 0 |
| Joints against the measured bands | 18 | 6 | 18 | 0 |
| Jolts, speed and hurry | 87 | 1 | 73 | 0 |
| One cycle into the next | 5 | 0 | 3 | 0 |
| Everything else | 5 | 0 | 5 | 0 |
| All | 260 | 7 | 197 | 0 |

On stairs and kerbs, whatever the kind, the page fails 6 of 67 names and the old engine 54.

## What still fails, and what somebody would see

| check | on the screen |
| --- | --- |
| heavy adult run speed carries over from one moment to the next | When the heavy runner is told to stop, the first foot down ends the fall in one frame, a little harder than the hardest landing of a run. |
| man stairs down joints with a riser of 0.146 m | On a low step the knee of the leg that passes to the next tread comes up about 10 degrees higher than in people. |
| man stairs down joints with a riser of 0.17 m | On a common step the leg that passes bends some 15 degrees more at the knee, as if to clear a higher edge. |
| man stairs up joints with a riser of 0.17 m | On a common step the thigh is lifted about 10 degrees less as the foot lands on the next tread, and the toes point up more. |
| woman stairs down joints with a riser of 0.146 m | On a low step the knee of the leg that passes to the next tread comes up about 10 degrees higher than in people. |
| woman stairs down joints with a riser of 0.17 m | On a common step the leg that passes bends some 15 degrees more at the knee, as if to clear a higher edge. |
| woman stairs up joints with a riser of 0.17 m | On a common step the thigh is lifted about 10 degrees less as the foot lands on the next tread, and the toes point up more. |

## Trembles

| check | page | old engine |
| --- | --- | --- |
| heavy run to stand trembles | passes | fails: 13, limit 0 |
| heavy run to walk trembles | passes | fails: 13, limit 0 |
| heavy run trembles | passes | fails: 13, limit 0 |
| heavy run, turning trembles | passes | fails: 12, limit 0 |
| heavy stairs down trembles | passes | fails: 22, limit 0 |
| heavy stairs up trembles | passes | fails: 9, limit 0 |
| heavy stand to run trembles | passes | fails: 3, limit 0 |
| heavy stand to walk trembles | passes | fails: 3, limit 0 |
| heavy walk to run trembles | passes | fails: 5, limit 0 |
| heavy walk trembles | passes | fails: 2, limit 0 |
| heavy walk, turning trembles | passes | fails: 5, limit 0 |
| man run to stand trembles | passes | fails: 7, limit 0 |
| man run to walk trembles | passes | fails: 5, limit 0 |
| man run trembles | passes | fails: 6, limit 0 |
| man run, turning trembles | passes | fails: 12, limit 0 |
| man stairs down trembles | passes | fails: 22, limit 0 |
| man stairs up trembles | passes | fails: 8, limit 0 |
| man stand to run trembles | passes | fails: 2, limit 0 |
| man stand to walk trembles | passes | fails: 1, limit 0 |
| man walk to run trembles | passes | fails: 7, limit 0 |
| man walk to stand trembles | passes | fails: 1, limit 0 |
| man walk, turning trembles | passes | fails: 2, limit 0 |
| old run to stand trembles | passes | fails: 12, limit 0 |
| old run to walk trembles | passes | fails: 6, limit 0 |
| old run trembles | passes | fails: 15, limit 0 |
| old run, turning trembles | passes | fails: 18, limit 0 |
| old stairs down trembles | passes | fails: 15, limit 0 |
| old stairs up trembles | passes | fails: 13, limit 0 |
| old stand to run trembles | passes | fails: 4, limit 0 |
| old stand to walk trembles | passes | fails: 4, limit 0 |
| old walk to run trembles | passes | fails: 5, limit 0 |
| old walk to stand trembles | passes | fails: 1, limit 0 |
| old walk, turning trembles | passes | fails: 3, limit 0 |
| small run to stand trembles | passes | fails: 12, limit 0 |
| small run to walk trembles | passes | fails: 9, limit 0 |
| small run trembles | passes | fails: 10, limit 0 |
| small run, turning trembles | passes | fails: 16, limit 0 |
| small stairs down trembles | passes | fails: 11, limit 0 |
| small stairs up trembles | passes | fails: 10, limit 0 |
| small stand to run trembles | passes | fails: 2, limit 0 |
| small stand to walk trembles | passes | passes |
| small walk to run trembles | passes | fails: 9, limit 0 |
| small walk to stand trembles | passes | fails: 2, limit 0 |
| small walk trembles | passes | fails: 13, limit 0 |
| small walk, turning trembles | passes | fails: 12, limit 0 |
| tall run to stand trembles | passes | fails: 2, limit 0 |
| tall run to walk trembles | passes | fails: 5, limit 0 |
| tall run trembles | passes | fails: 6, limit 0 |
| tall run, turning trembles | passes | fails: 7, limit 0 |
| tall stairs down trembles | passes | fails: 9, limit 0 |
| tall stairs up trembles | passes | fails: 5, limit 0 |
| tall stand to run trembles | passes | fails: 1, limit 0 |
| tall stand to walk trembles | passes | fails: 1, limit 0 |
| tall walk to run trembles | passes | fails: 9, limit 0 |
| tall walk trembles | passes | fails: 1, limit 0 |
| tall walk, turning trembles | passes | fails: 3, limit 0 |

## Leaves its place, slides or sinks

| check | page | old engine |
| --- | --- | --- |
| heavy adult stairsDown a planted foot stays put and nothing goes into the floor | passes | fails: -0.0192, limit -0.003 |
| heavy adult turns a planted foot stays put and nothing goes into the floor | passes | fails: 0.00895, limit 0.005 |
| heavy run, turning leaves its place mm | passes | passes |
| heavy run, turning slide mm | passes | passes |
| heavy stairs down leaves its place mm | passes | passes |
| heavy stairs down slide mm | passes | passes |
| lean adult stairsDown a planted foot stays put and nothing goes into the floor | passes | passes |
| man run, turning leaves its place mm | passes | passes |
| man run, turning sinks mm | passes | passes |
| man run, turning slide mm | passes | passes |
| old adult stairsDown a planted foot stays put and nothing goes into the floor | passes | fails: -0.0137, limit -0.003 |
| old adult turns a planted foot stays put and nothing goes into the floor | passes | fails: 0.00746, limit 0.005 |
| old run, turning leaves its place mm | passes | passes |
| old run, turning sinks mm | passes | passes |
| old run, turning slide mm | passes | passes |
| small adult stairsDown a planted foot stays put and nothing goes into the floor | passes | fails: -0.0195, limit -0.003 |
| small run, turning leaves its place mm | passes | passes |
| small run, turning sinks mm | passes | passes |
| small run, turning slide mm | passes | passes |
| small stairs down sinks mm | passes | fails: 3.88, limit 3 |
| tall adult stairsDown a planted foot stays put and nothing goes into the floor | passes | fails: -0.0145, limit -0.003 |
| tall adult stairsUp a planted foot stays put and nothing goes into the floor | passes | passes |
| tall run, turning leaves its place mm | passes | passes |
| tall run, turning sinks mm | passes | passes |
| tall run, turning slide mm | passes | passes |
| tall stairs up sinks mm | passes | passes |
| young adult stairsDown a planted foot stays put and nothing goes into the floor | passes | passes |

## The floor only pushes, and from under the feet

| check | page | old engine |
| --- | --- | --- |
| heavy adult chain the floor only pushes, and from under the feet | passes | fails: -2.2, limit 0 |
| heavy adult crouch the floor only pushes, and from under the feet | passes | passes |
| heavy adult kerb the floor only pushes, and from under the feet | passes | fails: -0.202, limit 0 |
| heavy adult run the floor only pushes, and from under the feet | passes | fails: -2.16, limit 0 |
| heavy adult stairsDown the floor only pushes, and from under the feet | passes | fails: -0.197, limit 0 |
| heavy adult stairsUp the floor only pushes, and from under the feet | passes | passes |
| heavy adult turns the floor only pushes, and from under the feet | passes | passes |
| heavy adult walk the floor only pushes, and from under the feet | passes | passes |
| lean adult chain the floor only pushes, and from under the feet | passes | fails: -2.85, limit 0 |
| lean adult crouch the floor only pushes, and from under the feet | passes | passes |
| lean adult run the floor only pushes, and from under the feet | passes | fails: -3.22, limit 0 |
| lean adult stairsUp the floor only pushes, and from under the feet | passes | fails: -0.276, limit 0 |
| lean adult turns the floor only pushes, and from under the feet | passes | passes |
| lean adult walk the floor only pushes, and from under the feet | passes | passes |
| old adult chain the floor only pushes, and from under the feet | passes | fails: -1.36, limit 0 |
| old adult kerb the floor only pushes, and from under the feet | passes | fails: -0.354, limit 0 |
| old adult run the floor only pushes, and from under the feet | passes | fails: -1.42, limit 0 |
| old adult stairsDown the floor only pushes, and from under the feet | passes | fails: -0.399, limit 0 |
| old adult stairsUp the floor only pushes, and from under the feet | passes | fails: -0.0182, limit 0 |
| old adult turns the floor only pushes, and from under the feet | passes | passes |
| old adult walk the floor only pushes, and from under the feet | passes | passes |
| small adult chain the floor only pushes, and from under the feet | passes | fails: -2.88, limit 0 |
| small adult kerb the floor only pushes, and from under the feet | passes | fails: -0.429, limit 0 |
| small adult run the floor only pushes, and from under the feet | passes | fails: -2.74, limit 0 |
| small adult stairsDown the floor only pushes, and from under the feet | passes | fails: -0.452, limit 0 |
| small adult stairsUp the floor only pushes, and from under the feet | passes | fails: -0.461, limit 0 |
| small adult turns the floor only pushes, and from under the feet | passes | passes |
| small adult walk the floor only pushes, and from under the feet | passes | passes |
| tall adult chain the floor only pushes, and from under the feet | passes | fails: -2.71, limit 0 |
| tall adult crouch the floor only pushes, and from under the feet | passes | passes |
| tall adult run the floor only pushes, and from under the feet | passes | fails: -3.29, limit 0 |
| tall adult stairsDown the floor only pushes, and from under the feet | passes | passes |
| tall adult turns the floor only pushes, and from under the feet | passes | passes |
| tall adult walk the floor only pushes, and from under the feet | passes | passes |
| young adult chain the floor only pushes, and from under the feet | passes | fails: -3.11, limit 0 |
| young adult crouch the floor only pushes, and from under the feet | passes | passes |
| young adult kerb the floor only pushes, and from under the feet | passes | fails: -0.212, limit 0 |
| young adult run the floor only pushes, and from under the feet | passes | fails: -2.88, limit 0 |
| young adult stairsDown the floor only pushes, and from under the feet | passes | fails: -0.223, limit 0 |
| young adult stairsUp the floor only pushes, and from under the feet | passes | fails: -0.349, limit 0 |
| young adult turns the floor only pushes, and from under the feet | passes | passes |
| young adult walk the floor only pushes, and from under the feet | passes | passes |

## Falls as a body falls, with both feet off the floor

| check | page | old engine |
| --- | --- | --- |
| heavy run fall off g | passes | fails: 0.709, limit 0.3 |
| heavy run, turning fall off g | passes | not asked |
| heavy stairs down fall off g | not asked | not asked |
| heavy walk to run fall off g | passes | fails: 0.607, limit 0.3 |
| man run fall off g | passes | fails: 0.739, limit 0.3 |
| man run, turning fall off g | passes | fails: 0.75, limit 0.3 |
| man stairs down fall off g | not asked | not asked |
| man walk to run fall off g | passes | fails: 0.807, limit 0.3 |
| old run, turning fall off g | passes | not asked |
| old stairs down fall off g | not asked | not asked |
| small run fall off g | passes | fails: 0.656, limit 0.3 |
| small run, turning fall off g | passes | not asked |
| small stairs down fall off g | not asked | not asked |
| small walk to run fall off g | passes | fails: 0.668, limit 0.3 |
| tall run fall off g | passes | fails: 0.777, limit 0.3 |
| tall run to stand fall off g | not asked | fails: 1.99, limit 0.3 |
| tall run to walk fall off g | passes | fails: 1.89, limit 0.3 |
| tall run, turning fall off g | passes | fails: 2.14, limit 0.3 |
| tall stairs down fall off g | not asked | not asked |
| tall walk to run fall off g | passes | fails: 0.57, limit 0.3 |

## Joints against the measured bands

| check | page | old engine |
| --- | --- | --- |
| man running at 2.5 m/s joints | passes | fails: 0.829, limit 0.9 |
| man running at 3.5 m/s joints | passes | fails: 0.829, limit 0.9 |
| man stairs down joints with a riser of 0.146 m | fails: 0.683, limit 0.9 | fails: 0.756, limit 0.9 |
| man stairs down joints with a riser of 0.17 m | fails: 0.805, limit 0.9 | fails: 0.61, limit 0.9 |
| man stairs up joints with a riser of 0.146 m | passes | fails: 0.829, limit 0.9 |
| man stairs up joints with a riser of 0.17 m | fails: 0.634, limit 0.9 | fails: 0.756, limit 0.9 |
| man walking at 0.88 m/s joints | passes | fails: 0.854, limit 0.9 |
| man walking at 1.26 m/s joints | passes | fails: 0.829, limit 0.9 |
| man walking at 1.58 m/s joints | passes | fails: 0.488, limit 0.9 |
| woman running at 2.5 m/s joints | passes | fails: 0.878, limit 0.9 |
| woman running at 3.5 m/s joints | passes | fails: 0.829, limit 0.9 |
| woman stairs down joints with a riser of 0.146 m | fails: 0.78, limit 0.9 | fails: 0.707, limit 0.9 |
| woman stairs down joints with a riser of 0.17 m | fails: 0.732, limit 0.9 | fails: 0.512, limit 0.9 |
| woman stairs up joints with a riser of 0.146 m | passes | fails: 0.878, limit 0.9 |
| woman stairs up joints with a riser of 0.17 m | fails: 0.634, limit 0.9 | fails: 0.732, limit 0.9 |
| woman walking at 0.88 m/s joints | passes | fails: 0.854, limit 0.9 |
| woman walking at 1.26 m/s joints | passes | fails: 0.854, limit 0.9 |
| woman walking at 1.58 m/s joints | passes | fails: 0.561, limit 0.9 |

## Jolts, speed and hurry

| check | page | old engine |
| --- | --- | --- |
| heavy adult chain speed carries over from one moment to the next | passes | fails: 1.91, limit 0.5 |
| heavy adult crouch speed carries over from one moment to the next | passes | passes |
| heavy adult kerb speed carries over from one moment to the next | passes | fails: 1.66, limit 0.5 |
| heavy adult run speed carries over from one moment to the next | fails: 0.564, limit 0.5 | fails: 1.7, limit 0.5 |
| heavy adult stairsDown speed carries over from one moment to the next | passes | fails: 1.68, limit 0.5 |
| heavy adult stairsUp speed carries over from one moment to the next | passes | fails: 0.631, limit 0.5 |
| heavy run jolt g | passes | fails: 66.8, limit 60 |
| heavy run speed x | passes | passes |
| heavy run to stand speed x | passes | fails: 1.68, limit 1.5 |
| heavy run to walk speed x | passes | fails: 1.71, limit 1.5 |
| heavy run, turning hurries in the air % | passes | not asked |
| heavy run, turning jolt g | passes | fails: 93.2, limit 60 |
| heavy run, turning speed x | passes | fails: 1.54, limit 1.5 |
| heavy stairs down jolt g | passes | fails: 63.9, limit 60 |
| heavy stand to walk speed x | passes | fails: 1.59, limit 1.5 |
| heavy walk speed x | passes | fails: 1.65, limit 1.5 |
| heavy walk to run jolt g | passes | passes |
| heavy walk to run speed x | passes | passes |
| heavy walk, turning speed x | passes | fails: 1.77, limit 1.5 |
| lean adult chain speed carries over from one moment to the next | passes | fails: 2, limit 0.5 |
| lean adult crouch speed carries over from one moment to the next | passes | passes |
| lean adult kerb speed carries over from one moment to the next | passes | fails: 1.39, limit 0.5 |
| lean adult run speed carries over from one moment to the next | passes | fails: 2.48, limit 0.5 |
| lean adult stairsDown speed carries over from one moment to the next | passes | fails: 1.35, limit 0.5 |
| lean adult stairsUp speed carries over from one moment to the next | passes | fails: 0.622, limit 0.5 |
| man run jolt g | passes | fails: 107, limit 60 |
| man run speed x | passes | fails: 1.53, limit 1.5 |
| man run to stand jolt g | passes | fails: 99.1, limit 60 |
| man run to stand speed x | passes | fails: 1.7, limit 1.5 |
| man run to walk jolt g | passes | fails: 159, limit 60 |
| man run to walk speed x | passes | fails: 2.31, limit 1.5 |
| man run, turning hurries in the air % | passes | passes |
| man run, turning jolt g | passes | fails: 117, limit 60 |
| man run, turning speed x | passes | fails: 1.61, limit 1.5 |
| man stand to walk speed x | passes | fails: 1.86, limit 1.5 |
| man walk speed x | passes | fails: 1.69, limit 1.5 |
| man walk to stand speed x | passes | fails: 1.6, limit 1.5 |
| man walk, turning speed x | passes | fails: 1.57, limit 1.5 |
| old adult chain speed carries over from one moment to the next | passes | fails: 1.45, limit 0.5 |
| old adult crouch speed carries over from one moment to the next | passes | passes |
| old adult kerb speed carries over from one moment to the next | passes | fails: 1.82, limit 0.5 |
| old adult run speed carries over from one moment to the next | passes | fails: 1.56, limit 0.5 |
| old adult stairsDown speed carries over from one moment to the next | passes | fails: 1.89, limit 0.5 |
| old adult stairsUp speed carries over from one moment to the next | passes | fails: 0.52, limit 0.5 |
| old run to walk speed x | passes | passes |
| old run, turning jolt g | passes | passes |
| old run, turning speed x | passes | passes |
| old stand to walk speed x | passes | fails: 1.55, limit 1.5 |
| old walk speed x | passes | fails: 1.6, limit 1.5 |
| old walk, turning speed x | passes | fails: 1.66, limit 1.5 |
| small adult chain speed carries over from one moment to the next | passes | fails: 3.15, limit 0.5 |
| small adult crouch speed carries over from one moment to the next | passes | passes |
| small adult kerb speed carries over from one moment to the next | passes | fails: 1.94, limit 0.5 |
| small adult run speed carries over from one moment to the next | passes | fails: 2.63, limit 0.5 |
| small adult stairsDown speed carries over from one moment to the next | passes | fails: 1.97, limit 0.5 |
| small adult stairsUp speed carries over from one moment to the next | passes | fails: 0.701, limit 0.5 |
| small run to stand jolt g | passes | fails: 116, limit 60 |
| small run to stand speed x | passes | fails: 2, limit 1.5 |
| small run to walk jolt g | passes | fails: 242, limit 60 |
| small run to walk speed x | passes | fails: 4.41, limit 1.5 |
| small run, turning jolt g | passes | fails: 126, limit 60 |
| small run, turning speed x | passes | fails: 1.87, limit 1.5 |
| small stand to walk speed x | passes | fails: 1.8, limit 1.5 |
| small walk speed x | passes | fails: 1.77, limit 1.5 |
| small walk, turning speed x | passes | fails: 1.82, limit 1.5 |
| tall adult chain speed carries over from one moment to the next | passes | fails: 2.28, limit 0.5 |
| tall adult crouch speed carries over from one moment to the next | passes | passes |
| tall adult kerb speed carries over from one moment to the next | passes | fails: 1.08, limit 0.5 |
| tall adult run speed carries over from one moment to the next | passes | fails: 2.45, limit 0.5 |
| tall adult stairsDown speed carries over from one moment to the next | passes | fails: 0.94, limit 0.5 |
| tall adult stairsUp speed carries over from one moment to the next | passes | fails: 0.776, limit 0.5 |
| tall run jolt g | passes | fails: 87, limit 60 |
| tall run to stand jolt g | passes | fails: 164, limit 60 |
| tall run to stand speed x | passes | fails: 2.12, limit 1.5 |
| tall run to walk jolt g | passes | fails: 163, limit 60 |
| tall run to walk speed x | passes | fails: 2.14, limit 1.5 |
| tall run, turning jolt g | passes | fails: 132, limit 60 |
| tall run, turning speed x | passes | fails: 1.71, limit 1.5 |
| tall stand to walk speed x | passes | fails: 1.94, limit 1.5 |
| tall walk to run jolt g | passes | fails: 72.4, limit 60 |
| tall walk to stand speed x | passes | fails: 1.54, limit 1.5 |
| young adult chain speed carries over from one moment to the next | passes | fails: 2.41, limit 0.5 |
| young adult crouch speed carries over from one moment to the next | passes | passes |
| young adult kerb speed carries over from one moment to the next | passes | fails: 1.66, limit 0.5 |
| young adult run speed carries over from one moment to the next | passes | fails: 2.7, limit 0.5 |
| young adult stairsDown speed carries over from one moment to the next | passes | fails: 1.7, limit 0.5 |
| young adult stairsUp speed carries over from one moment to the next | passes | fails: 0.697, limit 0.5 |

## One cycle into the next

| check | page | old engine |
| --- | --- | --- |
| man one run cycle into the next speed m/s | passes | passes |
| old one run cycle into the next place mm | passes | fails: 10.4, limit 5 |
| small one run cycle into the next place mm | passes | fails: 5.15, limit 5 |
| tall one run cycle into the next angle deg | passes | passes |
| tall one run cycle into the next place mm | passes | fails: 12.2, limit 5 |

## Everything else

| check | page | old engine |
| --- | --- | --- |
| a shin four ticks ahead and the whole walk is not | passes | fails: 1.6, limit 1.5 |
| man running at 3.5 m/s rise and fall of the centre of mass | passes | fails: 0.0313, limit 0.024 |
| man walking at 0.88 m/s rise and fall of the centre of mass | passes | fails: 0.0121, limit 0.0108 |
| woman running at 3.5 m/s rise and fall of the centre of mass | passes | fails: 0.0335, limit 0.024 |
| woman walking at 0.88 m/s rise and fall of the centre of mass | passes | fails: 0.014, limit 0.0108 |
