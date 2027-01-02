# Life

What people do when nobody tells them anything.
Stage 1: three people wait, each in their own way, and each notices a ball.

## The pieces

| File | What it answers |
| --- | --- |
| `src/life/wait.ts`, `waits.json` | What somebody does while nothing happens: 44 short pieces of real people, chosen by this person's own habits. |
| `src/life/lay.ts` | Puts trunk, head and arms of the wait on the pose the engine made. |
| `src/life/touch.ts`, `palm.ts`, `shape.ts`, `skin.ts` | How the hands of one body hold in each rest, solved once on its skin and the clothes over it (`fit`, in a thread of its own on the page), and in every tick the little that keeps the arms on the body and out of each other. |
| `src/life/kept.ts`, `data/fits-1.bin` | Fits made earlier, each with a mark of the body and the clothes it is of. The file holds those of the page's own three people. |
| `src/life/stance.ts` | Which leg carries, where the free foot goes, and the feet put in order after a turn. |
| `src/life/notice.ts` | What somebody knows, and when they come to know it. |
| `src/life/attend.ts` | Where they look, and how much of chest, hips and feet goes with the head. |
| `src/life/life.ts` | `step()` calls them in order, fills the `Ask` and writes `now.why`; `finish()` lays the learned part over the frame that comes back. |
| `src/life/manner.ts` | What stays the same in one person: how they turn, how stiff the neck is, how the hands hang. |
| `src/life/ease.ts` | `atEase(person)`: the angles of one still rest, for pages and sheets, as uneven at hips and shoulders as fifty recorded people. It is solved once, without the engine: about 3 ms each here. |
| `src/life/look.ts` | `EYES_ALONE`: the eyes turn at most 15 degrees, then the head comes along. |
| `src/life/chance.ts` | Waits with a long tail, one stream of draws for each part of each person. |
| `src/life/cast.ts`, `ball.ts`, `waiting.ts`, `tick.ts` | Who waits and where, the ball, and all of them on one clock of 1/60 s. |
| `src/motion/ask.ts`, `stand.ts`, `arms.ts` | The door to the engine, the small steps, the named rests of an arm. |
| `src/viewer/person/builder.ts` | The only place where a page asks for a body, the same in every tab. `src/viewer/life/figure.ts` poses it between two ticks. |
| `src/viewer/life/group.ts`, `group.worker.ts`, `store.ts` | The group lives in a thread of its own, five ticks ahead of the picture. It asks `store.ts` for kept fits, in the file or on the device (`shelf.ts`), and checks their marks; only for somebody without one does the page start `worker.ts`. A group has waited 6 s when it is first seen, and only the last of them have hands on bodies, which are most of the work. With `&t=` the page works missing hands out first, so the moment is the same on every visit. The page gets the clothes ready between the pictures before the first pose, so that nothing stops when the group comes. |

Legs, hips and balance are asked for, never named: headings, a share of weight, a place for the free foot and a named rest, and the engine does it or says why not in `Mover.told`.
An empty `Ask` puts everybody in the same places as no `Ask`: `src/motion/golden.test.ts` holds that.

## Rules

- Everybody answers to the tick before, so their order never matters.
- One new thing in two seconds, and nobody begins anything or lifts a foot within 0.7 s of somebody else. A ball may break in.
- While somebody looks at something, the head and the turn of the back are the look's; on the way round everything is the engine's and the arms come down. The learned part comes and goes in about a second.
- The hips make up for what the learned trunk and arms weigh.
- Two forearms that cross stay on the same side of each other until they part. Whatever is left of one arm in the other is taken out in every tick by the one on top.
- An arm takes 0.75 to 0.95 s from one place to another, 0.2 more past 65, and the trunk goes along a little.
- Everybody has their own clock. Whoever is about to move an arm waits while somebody beside them moves, and people beside each other seldom rest the same way.
- After 8 s without a change of leg or arms, the longer it lasts the likelier the next piece brings one; not for people over 65 (our choice).
- Both arms are left alone for a time drawn from the recordings, longer in calm people. A change once begun ends in a rest: 5 of the 44 recorded pieces are left out because a hand stops halfway in them.
- A hand on the hip lies on the shirt, not on the skin 3 cm under it, by every part of it, palm, thumb and fingers. The shirt goes with arms and legs, so it is measured in each hold with the hips to either side, and the round forms are put right by how far the finished hand really is.
- On the hip the fork between thumb and index sits above the hip bone, the palm lies on the shirt and each finger closes until it touches. That is solved on skin and cloth themselves (`palm.ts`), because the round forms do not know a flat hand on a curved side. Cloth comes out where a leg bends or turns under it and where the weight goes over, so for each body the fit walks legs and trunk through what people who wait do, and learns from that how far palm and fingers go out or in.
- The hand under an elbow comes up from below, with the wrist straight sideways. A few starts are tried and judged on the real skin with the head looking to either side, by palm, by every finger and by what the two forearms press into each other; then each digit closes by itself until its end lies on that arm, because no single fist fits all five. While the person lives only shoulder and elbow of that arm move.
- A chin with a hand under the elbow was recorded only between folded arms. Its pieces keep trunk, head and weight as recorded, and before and after it both arms hang (`cut.py`).
- The hand at the chin keeps its fingers half closed and goes with the head alone, and the arm that props it comes after. It is put right on the head once it is where it rests, with the head turned to either side. Both forearms are kept out of the shirt by as much as the real skin says.
- A hand that rests holds one place: a point and two directions, chosen for the body once and kept as seen from what carries it, which is the cloth's own mix of bones on the trunk, the other hand, upper arm or forearm, or the head. In every tick the arm is solved for that place, so the shoulder and the forearm take up what the body does and the hand does not slide. Only the cloth coming out or in moves it, slowly, and not before the hand is there. The cloth is measured where the hand is laid, not where the arm happens to be. What the arm went round on its way is let go of as the hand arrives.
- A hand is put on its place only once it is beside it: drawn there from further off, the forearm went straight through the trunk or the other arm. Until then it goes round, and under an elbow only once that arm is up. It is also the first to leave: the arm above waits at the chin until the hand below is halfway out, and that hand stays open, its hooked fingers straightened, until it is clear. While either arm is on its way, the one below waits rather than go further into the other.
- A hand that sets off for the chin or for an elbow from beside or behind the hips goes round them: past the side of the thigh with the elbow bent, and only then in and up. One that hangs ahead of them goes straight. Where the arm meets the trunk on that way, it gets out to the side and never back, because back is where it was caught.
- Cloth goes over the bones as legs and trunk move, and the skin of an elbow as that arm bends and turns. Both are measured on each body, and the place goes along. The hand under an elbow turns about the very skin that touches.
- While a hand lies on a hip the chest turns over the hips at 8.5 degrees a second at most, and slower while the trunk bends or a leg swings, because each of these draws the shirt away under that hand. Neck and head make up for it: nine tenths of the time the head points within 7 degrees of where it did without this, and at most 24 away for a moment. The speed is our choice, by the slide it leaves. When the hand lets go, the chest catches up with the hips and slows down as it gets there: in four scenes of turning to a ball its speed over the hips changes by 0.8 degrees a tick at most, against 3.4 when it stopped in one.
- An elbow is kept out of the shirt by its real width, put right by what was measured on each body.
- Every hold is judged as it is lived in, with the last push that takes an arm out of the body.
- Until somebody's fit is known their arms hang loose: they breathe, look and shift their weight, and draw only pieces with both hands down. From the next change on they rest anywhere.
- A kept fit is used only if the version of the code, the body and the clothes are the same, by 60 points of each to 0.1 mm. Else it is worked out again. The marks are of the bodies the page builds, with the neck fitted to the head.
- What is worked out while people are on screen never moves a hand that rests. With their next change both hands come down, the new fit is taken there, and the arms go over to it in 0.6 s. The group is not started again.
- The file has only numbers worked out from a body, nothing of a recording.
- An arm let go turns at most 2.8 radians a second at shoulder and elbow together.
- Arms are worked out every second tick, and every sixth once all hands rest, with the search for a way round in the ticks between: no tick has all the work, and people beside each other take turns. In every tick they are drawn towards that as by a soft spring, so a sudden answer does not show as a jolt, and a hand that rests is put back on its place.
- A look goes over to somebody's own or back in half a second, or in 0.0123 s for every degree that the head then has to go if that is longer. The chest of somebody who stands turns at most 55 degrees a second. So neither outruns the recorded people, who reach 275 and 65.
- A hand that on paper lets go of its hold, or hangs, while its arm stays as it does on a hip lay there all along: those recorded pieces are left out (`adrift` in `cut.py`), because on another body the hand would hang in the air.
- A hand keeps about 9 cm from anybody else, and the recorded arms are softened over half a second (both our choice).
- With nothing happening, a hand closes a little or the hips shift by a centimetre every 3 to 8 seconds (our choice).
- No noise on any joint: sway is what was recorded, up to 3 cm forward or back: past the heels the engine cannot hold the mass and the person falls.
- The head takes the whole angle to the side while there are no eyes, up to 49 degrees from the chest; the chest takes over the rest.
- Looking down, the eyes take the first 20 degrees, the head goes at most 24 and tilts on top of the neck, so the face does not travel ahead.
- Half a turn is never asked for in full, only 165 degrees, so that head and feet always agree on the way round.
- Moved by the engine alone, somebody resting on a leg curves the spine back past level: shoulders 4.3 degrees against hips of 4.5, chest turned 2.7 away, head level.
- A look to the side beyond 8 degrees goes 0.36 through the back (0.42 past 65), the hips joining a little from 35. A look at the floor bends the back by up to 5 degrees.
- Turning, no planted foot points more than 40 degrees from the hips: the foot left behind lifts its heel and turns on its ball.
- People side by side set off with different feet, unless one of them rests on that foot: the free one always goes first.
- The two hands of a person are never alike. They stay so while walking.
- A foot that lands takes the load at 2 m/s across the floor, never at once.
- Who cares less about the ball notices it later as a rule, not always.
- In a turn the arms trail the chest.
- A turn is opened by the head, by head and hips together, or by the hips, with the head after them once they have turned 18 degrees, and the feet stop up to 35 degrees short of the ball while the head makes up for it. People side by side differ in who opens and in how many steps they take (the three are drawn evenly and the degrees are our choice).
- The arms belong to the engine on the way round, and are still kept out of trunk and thighs: before, the hand went up to 5 cm into the thigh of a leg that swung out.
- After looking elsewhere for a while, somebody turned away from their first direction goes back to it.

## Numbers

| What | Published | Ours |
| --- | --- | --- |
| Hips across when standing | 0 to 5.6 degrees, median 2 ([PMC10229507](https://pmc.ncbi.nlm.nih.gov/articles/PMC10229507/), on both feet) | 4.5 on one leg, 3.2 past 65 |
| Two thirds of the weight on one leg | 47 % of the time, 50 people ([StayStill](https://zenodo.org/records/18741736), our own reading) | 53 % at 30 years, 16 % at 72 (`life-check.ts rests`) |
| At least 15 % of the weight goes over | 4.3 to 26.4 times a minute, middle 11.9 (the same) | 14.9 at 30 years, 9.9 at 72 (the same) |
| The arms change what they do | 3.4 to 20 times a minute, middle 10.5, every gesture counted (the same) | from one rest to another 4.8 times a minute (`life-check.ts arms`); gestures inside a piece are not counted |
| Five and ten seconds with no change of arms | 59 and 42 of 100 (the same) | 63 and 37, in 24 people for a minute each (`life-check.ts arms`) |
| Three or more changes of arms in five seconds | 4 of 100 (the same) | 0.1 |
| Turning half round, 20 to 40 years | 2.95 to 4.31 steps, 1.7 to 3.1 s, head up to 17 to 22 degrees ahead of the chest ([PMC8074235](https://pmc.ncbi.nlm.nih.gov/articles/PMC8074235/), fast to slow) | see the report of `life-check.ts turns` |
| The same past 65 | 3.38 to 4.81 steps, 2.2 to 3.2 s, 9 to 19 degrees | the same |
| Fastest hand in a turn, against shoulders and neck | 0.38 to 1.39 m/s, middle 0.62, most 1.98 (StayStill, 34 turns of 35 to 77 degrees by 13 people, our own reading) | most 1.98 in 8 groups turning up to 165 degrees |
| Upper back in a move of the neck | takes part in every direction, less than the neck ([Man Ther 2013](https://doi.org/10.1016/j.math.2013.03.002)) | 0.28 of a look down, 0.36 of a look aside |

In a turn towards a ball behind, our heads go 31 to 51 degrees ahead of the chest, more than the study: held to its numbers, a blind judge saw heads carried round by the body.
We found no published shoulder line for somebody resting on one leg, so the 4.3 degrees are our own choice.
So are the hold of a look, the shape of the hands, the small steps, and how much people care.
How the old wait is our own choice too: nobody recorded was over 65. They take the calmest pieces and keep the weight on both feet, led by Prado 2011, which found four times fewer full shifts.
How the pieces were made is in `tools/base-espera/README.md`.
Reaction, order of the turn and 87/13 on one leg come from studies, by way of the plan.

## How to look at it

```sh
node tools/life-film.ts wait            # twenty seconds with nothing happening, out/life/wait-0.mp4
node tools/life-film.ts turn            # a ball behind them on one side, then the other
node tools/life-film.ts turn --sheet 0.8,10,20   # the same as one picture of frames in order
node tools/life-check.ts                # rests, order of the turn, feet, force; the head moves by itself now, which blurs when it starts
node tools/life-hands.ts                # every hold large as three people live in it, with the gap to what the hand lies on, out/life/hands.png
node tools/life-hands.ts wait 0         # the same in movement: one arm in the other, two people, the fastest hand
node tools/life-fits.ts                # the file of ready fits, after every change to bodies, clothes or hands
node tools/life-slip.ts face 0 30         # how far a hand under an elbow goes over that arm in any second
node tools/life-slip.ts lived 0 180       # the same of hands on the hip, as people wait
node tools/life-touch.ts [gl] [wide]    # the page on a screen as big as a phone's or a computer's: taps, both sides, leaving and coming back, the blind pairs
```

What came out of a scenario is kept in `out/life/records.jsonl`, outside git: commit, group, seeds, seconds, result and the command that gives it again.

```sh
node tools/life-record.ts wait 0 20     # nothing happens; the group is 0 to 7
node tools/life-record.ts turn 4 15     # a ball rolls behind them
node tools/life-record.ts hip 0 16      # everybody keeps both hands on the hips; also face and beside
node tools/life-record.ts hip bodies 8  # a lean, an average and a heavy person instead of a group
```

`face 0 16` does not pass today: kept under the elbow for 30 s, the man's hand goes 5 to 8 mm into that arm.

It passes when nobody falls, no planted foot slides a millimetre and no hand goes deeper than 3 mm into cloth, bare skin or the other arm, and no resting hand is more than 8 mm off.
It is measured on the finished person in shirt and trousers, in the pose of that moment (`tools/worn.ts`, `cloth-gap.ts`).

`src/life/dressed*.test.ts` and `slip*.test.ts` hold the limits for hands that rest, on the finished skin and clothes:
every hold on a lean, an average and a heavy body from 5 to 11 s, nothing deeper than 5 mm, and on the hip the heel of the hand, the knuckles and every fingertip no more than 8 mm off;
and in the page's own three people no hand that slides more than 5 mm in any second under an elbow, for 30 s, or more than 9 mm on the hip, for 150 s as they wait.
`dressed-seen.test.ts` holds the 5 mm from the moment they are first seen.
The worst of each, before and after hands kept one place:

| | Deepest, before | after | Slides within a second, before | after |
| --- | --- | --- | --- | --- |
| Hips | 2.6 mm | 1.3 mm | 79 mm | 6.6 mm |
| Hand at the chin | 8.6 mm | 4.2 mm | 74 mm | 3.5 mm |

Deepest is from `dressed.test.ts`, sliding from `node tools/life-slip.ts hip 0 30` and `slip-arms.test.ts`.

On the hip the palm hung in the air before: heel up to 20 mm off, knuckles 28 and fingertips 15. Now that is 5, 6 and 5 mm.
Turning for a ball, a head or hand used to be somewhere else from one picture to the next, a head by up to 3.5 cm and a hand by up to 15. `jolt.test.ts` taps in eight places beside and behind the page's three, and lets the speed of a hand change by no more than 10 mm in a tick and that of a head by no more than 5. They change by 8.9 and 2.5 there, and by 4.0 and 1.9 with the engine alone, before the learned wait is added. In 24 other taps, drawn at random, a hand got to 12 mm, and to 6.7 with the engine alone.
Two more groups take up holds by themselves, one while it waits and one in the middle of a turn: once a hand is there it is in nothing by more than 5 mm (3.0 at most; 30 before).
The page's three people also take up every hold from hanging arms: on the way there and back no arm goes further than 15 mm into cloth, skin or the other arm (6.9 at most), nor stays deeper than 5 mm for longer than 0.35 s. That is looked at 30 times a second, when they begin after three seconds.
One person of another group is let past by name: as the hand leaves the chin, the forearm is up to 9.6 mm in the shirt for 0.7 s. Pictures of it do not show that.
What happens when a hold is taken up at other moments is under Limits.
The scenarios are simulated: the page and a real phone are not part of them.

## Limits

- The shirt hangs free from the chest to the hip, so it turns with the chest while the hand on the hip stays with the pelvis. The cloth shears under the hand, and no hand that keeps its form can follow all of it: the best one still slides 4 to 8 mm over some part of the shirt in a second. Ours stays under 9 mm there in any second, against 5 in the other holds. Of 114 hands on hips, in 63 people who waited for 90 seconds (`life-slip.ts lived 0 90`, groups 0 to 20), two went 1.0 and 1.1 mm further, for 1.0 s of 4914 together. The tip of the thumb, furthest up, slides up to 34 mm. A real hand would hold the cloth in place. Ours does not pull it along.
- On its way to or from a hold an arm can go deep into cloth, skin or the other arm. In the page's three people as they wait for three minutes none went further than 10 mm. With taps on the floor, in nine stories of ten minutes and 197 chins, no hand on its way to or from a chin or an elbow went 15 mm into the cloth, and one went 15.6 mm into the other arm, for a thirtieth of a second. Before the arm knew the way round the hips, 8 of 209 went further than 15 mm, up to 80 mm in the trousers and 79 in the back of the shirt. One that had arrived was up to 23 mm in, for 0.2 s, in 160 minutes looked at then. A hand on its way to or from a hip has no such way: 14 of 287 went further than 15 mm into the shirt, most of them for a tenth of a second as they left, and one 54 mm, for 1.2 s. Before that way was there, of 72 people of eight groups made to put a hand to the chin after 3, 3.6 and 4.3 seconds, 23 went further than 15 mm or stayed deeper than 5 mm for longer than 0.35 s, 19 went further than 10 mm, and two were 30 mm in or more when their hands should have been there. Without the soft spring it was 19 and 14, but then a hand or elbow of the page's three got faster by more than 7 mm in a tick 14 times in three minutes, against none now.
- A hand that goes under an elbow may stop beside it and wait for the other arm. Of 192 hands two came more than a second late, the later one 2.0 s. With taps on the floor in between, none of the page's three had a hand caught behind the back in 41 stories of ten minutes, 915 chins. Before the arm knew the way round it was 14 in 933. Should one be caught all the same, both hands come down after 1.5 s. Groups that are not on the page were not looked at again.
- Turning round for a ball, none of 72 people has the force of the floor come from more than 5 cm outside their feet. With one tap after another it does in the page's three, as a foot lands: 7 cm at the furthest, for 0.02 s, in eight stretches of a minute and a half.
- Nobody folds their arms or has their hands behind the back or together in front, though arms spent 22, 8 and 7 % of the recorded time so. In about one fold in a hundred one arm went through the other on the way there, in plain sight; kept from that, some people stopped halfway. `touch.ts` still works the folded arms out, because the shirt under the arm that props a chin is measured in them. Behind the back one hand went up to 3 cm through the other wrist on the way there, on some bodies. In front the hand on top held nothing: it hung 2 to 22 mm off the other wrist, which slid up to 26 mm under it in a second. The recorded pieces with any of them are left out.
- With the arms just hanging, a forearm can reach 9.8 mm into the shirt or the trousers when the weight goes onto one leg, over 5 mm for 5.5 s of 180 in the page's three people. Close up it looks like an arm that lies against the cloth.
- Before the soft spring the hand under an elbow once jumped about 1 cm and back within two frames, in 45 s of three people who are not on the page. That was not looked for again in other groups; in the page's three no hand or elbow got faster by more than 6.6 mm in a tick. With changes of direction counted too, 7 mm are passed 3 times in three minutes and 8 times in ten, 9.2 mm at most, and 11.8 in three other groups.
- Nothing was tried on a real phone.

The page is `?view=life`.
`&n=3` gives another three, `&t=4` one moment (with people whose hands nobody worked out yet, the first visit takes about half a minute on a computer), `&measure=3` the cost on this device, `&prova=1` the blind pairs.
