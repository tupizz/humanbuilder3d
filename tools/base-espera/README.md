# Waiting, learned from real people

How `src/life/waits.json` was made. The code that plays it is in `src/life/wait.ts`, `lay.ts` and `touch.ts`.

## The recordings

StayStill: 50 people of 22 to 65, none an actor, 105 minutes, MIT License (link and sentence in `docs/SOURCES.md`).
They were told to imagine waiting in the street for two minutes and knew they were being recorded.
Nobody in it is over 65 and no file tells the age, so the slower way of the old is our own choice, led by Prado 2011 (old people shift their weight fully four times less).
The capture has no markers: fingers are missing, and the tilt of the hips is wrong (a planted foot goes up and down with it, correlation -0.9), so neither is used.

## What people do while they wait

Middle person of the fifty, and the ones at 10 and 90 of a hundred.

| | middle | 10 | 90 |
| --- | --- | --- | --- |
| weight goes to the other side, a minute (at least 15 % of it) | 11.9 | 4.3 | 26.4 |
| one passage takes, s | 1.3 | 0.9 | 2.2 |
| share of the weight that goes over | 0.42 | 0.19 | 0.74 |
| time between two passages, s | 0.4 | 0.1 | 6.6 |
| a foot is put somewhere else, a minute | 2.7 | 0 | 14 |
| an arm changes what it does, a minute, both together | 10.5 | 3.4 | 20 |
| the head turns more than 12 degrees, a minute | 14 | 7 | 25 |
| how far such a turn goes, degrees | 27 | 13 | 75 |
| spread of the head within five seconds, degrees | 9 | 1.9 | 27 |
| spread of hips and shoulders in turn, degrees | 5 and 8 | 2.5 and 3.5 | 15 and 20 |

Weight mostly rocks there and back: half of all passages are followed by the next within 0.4 s, one in ten by a rest of more than 6.6 s.
The weight is clearly on one leg 47 % of the time.
Standing for half an hour with nothing to act, people move much less (Duarte and Zatsiorsky 1999: about two changes of posture a minute), so these numbers are the lively side of waiting.

| the arm | time | people who do it | held, middle and 90 of a hundred |
| --- | --- | --- | --- |
| hangs | 38 % | 48 | 5.7 and 30 s |
| crossed | 22 % | 34 | 7.3 and 45 s |
| on the hip | 10 % | 24 | 2.5 and 21 s |
| raised, doing something | 9 % | 27 | 2.4 and 12 s |
| behind the back | 8 % | 16 | 4.1 and 18 s |
| held in front with the other hand | 7 % | 14 | 4.8 and 53 s |
| at the face | 5 % | 26 | 2.6 and 10 s |

## How it is made

1. `cut.py` keeps 113 short pieces of 40 people, 3 to 14 s each, that start and end in a quiet moment with both feet in place. They form a net between seven rests: hanging, crossed, behind, in front, both hands or one on the hips.
2. `wait.ts` walks that net for one person, from their own seed: how lively they are, which rests they like, left and right swapped at will, never a piece again while it is fresh. What is left of the pose before dies away like a spring.
3. The engine stands on its own feet, carries the weight where the piece says and moves the free foot only when the weight stays away for two seconds.
4. `cut.py` also writes when each hand reaches and leaves a hold. `touch.ts` has every hold solved for each body, and brings the arms there and back. `lay.ts` puts trunk, head and arms on the pose.
   The capture cannot tell which of two folded forearms is on top (they come as close as nothing), so each person has a habit.

**The grips are ours, by rule, not learned: the recordings have no fingers.**
In front the hand on top holds the other wrist; behind, the one next to the body does; under a raised elbow the palm is its seat; with folded arms one hand lies on the other upper arm and the other goes between arm and ribs.
All fingers close by one number, so the middle ones stay up to 2 cm off a thin wrist.

## What the recordings say about a change

| | middle | 10 | 90 |
| --- | --- | --- | --- |
| a step in place, s | 1.03 | 0.7 | 1.57 |
| the foot in the air, s | 0.63 | | |
| how high and how far it goes, mm | 27 and 80 | | |
| an arm from one place to another, s | 0.7 to 0.9 | | |
| trunk while an arm changes, degrees: bend, side, turn | 2.0, 1.5, 6.3 | | |
| the same while nothing changes | 1.1, 0.9, 3.3 | | |

The chest follows a head turned 30, 50, 70 and 90 degrees from the hips by 7, 13, 21 and 32.
Looking down 20 degrees the back does not bend, at 30 by 1, at 40 by 6, beyond that by 21.

Both arms are left as they are, in a rest, for (seconds, nine numbers that part each hundred rests into ten; a rest cut off by the end of the recording counts for as long as it was seen):

| | 10 | 20 | 30 | 40 | 50 | 60 | 70 | 80 | 90 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| calm third | 1.4 | 2.1 | 3.1 | 4.9 | 8.2 | 13.7 | 17.2 | 26.9 | 48.2 |
| middle third | 1.3 | 1.8 | 2.3 | 3.1 | 5.0 | 7.0 | 10.0 | 14.4 | 22.8 |
| restless third | 1.1 | 1.6 | 2.2 | 3.2 | 4.8 | 6.6 | 9.6 | 13.8 | 24.9 |

Of all stretches of five seconds 59 in 100 have no change of arms, and 42 in 100 of ten seconds.
`wait.ts` draws from this table when a rest begins and prefers the pieces that change the arms when that time is over.
It leaves out 25 of the 113 pieces: a hand waits in them for an arm that is not there, or stops on the way for less than 2.5 s.
Every recorded way behind the back is among those, so hanging and behind follow each other directly and `touch.ts` makes the change. That is our choice.

Who begins a turn: in 34 turns of 35 to 77 degrees by 13 people the head was more than 0.1 s ahead of the hips in 29 of 100, together with them in 38 and after them in 32.
One in ten was ahead by 0.33 s or more and one in ten behind by 0.26 or more; the chest never left the hips by more than 0.13. They took 0 to 4 steps.
Nobody in the recordings turns half round, so for a ball behind somebody these numbers are carried over, not measured.

## The judge

One fresh critic, three pairs of 20 s films at 12 frames a second, the same people, body and camera, sides shuffled and names hidden, against the formula of tag `life-2` with the newer neck on both sides.
Points for the learned wait: 80, 83 and 78 of 100.
It named a forearm that went through the other, a hand that stops short of the chin, a look down with the neck far ahead, and two people stepping together.
All four were mended afterwards; the critic has not seen that.
That critic saw the wait alone, before looks, the ball and the turns were joined to it.

## Run

`MOTION_DATA=<folder> python -I -B tools/base-espera/measure.py` prints the tables, `stays.py` the times of rest and the turns, `cut.py` writes `src/life/waits.json`, and `node tools/life-film.ts wait` shows it.

## Licence

MIT License, Copyright (c) [2026] [Eneko Atxa landa]. The whole notice is in `LICENSE-staystill.txt`.
A copy lies next to `src/life/waits.json`.

## The people behind it

They may ask for their data to be removed.
`waits.json` names nobody: a piece says only whether it comes from the calm, the middle or the restless third.
Two pieces of one person can still be told where one ends in the very moment the other begins.
`cut.py` knows who each piece is from while it runs, so leaving somebody out there and running it again takes them out.
