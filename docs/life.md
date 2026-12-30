# Life

What people do when nobody tells them anything.
Stage 1: three people wait, each in their own way, and each notices a ball.

## The pieces

| File | What it answers |
| --- | --- |
| `src/life/wait.ts`, `waits.json` | What somebody does while nothing happens: 113 short pieces of real people, chosen by this person's own habits. |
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
| `src/viewer/life/group.ts`, `group.worker.ts`, `store.ts` | The group lives in a thread of its own, five ticks ahead of the picture. It asks `store.ts` for kept fits, in the file or on the device (`shelf.ts`), and checks their marks; only for somebody without one does the page start `worker.ts`. The page gets the clothes ready between the pictures before the first pose, so that nothing stops when the group comes. |

Legs, hips and balance are asked for, never named: headings, a share of weight, a place for the free foot and a named rest, and the engine does it or says why not in `Mover.told`.
An empty `Ask` puts everybody in the same places as no `Ask`: `src/motion/golden.test.ts` holds that.

## Rules

- Everybody answers to the tick before, so their order never matters.
- One new thing in two seconds, and nobody begins anything or lifts a foot within 0.7 s of somebody else. A ball may break in.
- While somebody looks at something, the head and the turn of the back are the look's; on the way round everything is the engine's and the arms come down. The learned part comes and goes in about a second.
- The hips make up for what the learned trunk and arms weigh.
- Two forearms that cross stay on the same side of each other until they part: behind the back and in front the lower arm lies on the body first and the other passes over it, and leaves in the reverse order. Whatever is left of one arm in the other is taken out in every tick by the one on top.
- An arm takes 0.75 to 0.95 s from one place to another, 0.2 more past 65, and the trunk goes along a little.
- Everybody has their own clock. Whoever is about to move an arm waits while somebody beside them moves, and people beside each other seldom rest the same way.
- After 8 s without a change of leg or arms, the longer it lasts the likelier the next piece brings one; not for people over 65 (our choice).
- A hand goes to the back and leaves it round the hip, never straight through; the second hand passes behind the first (our choice).
  The upper arm goes no further back than people do: in 19 recorded ways of 10 people it came to 30 degrees from the line of the trunk in the middle one, 35 in one of ten and 43 at most. Ours comes to 31 to 38.
  The first hand lies open on the back, the other wrist comes into it from outside, and only then it closes, in a quarter of a second (our choice: the recordings have no fingers). It opens again before that wrist leaves.
- Both arms are left alone for a time drawn from the recordings, longer in calm people. A change once begun ends in a rest: 25 of the 113 recorded pieces are left out because a hand stops halfway in them.
- A hand on the hip, behind the back or in folded arms lies on the shirt, not on the skin 3 cm under it, by every part of it, palm, thumb and fingers. The shirt goes with arms and legs, so it is measured in each of these holds with the hips to either side, and the round forms are put right by how far the finished hand really is.
- On the hip the fork between thumb and index sits above the hip bone, the palm lies on the shirt and each finger closes until it touches. That is solved on skin and cloth themselves (`palm.ts`), because the round forms do not know a flat hand on a curved side. Cloth comes out where a leg bends or turns under it and where the weight goes over, so for each body the fit walks legs and trunk through what people who wait do, and learns from that how far palm and fingers go out or in.
- Behind the back the hand next to the body holds the other wrist, and there each digit closes by itself until its end lies on that arm, because no single fist fits all five: they follow the wrist as it moves in the hand. The thumb of a heavy body may stay up to 13 mm away.
- The hand under an elbow comes up from below, with the wrist straight sideways. A few starts are tried and judged on the real skin with the head looking to either side, by palm, by every finger and by what the two forearms press into each other; then each digit closes by itself, as round the wrist. While the person lives only shoulder and elbow of that arm move.
- In folded arms the arm below goes behind the one on top: its hand stays behind the middle of that forearm, hidden from above and nearly so from below.
- To fold, the arm on top is across the belly first and the other comes in under it. Both forearms are bent and turned in while the upper arms are still down; the other way about they reach out ahead, as if for somebody. To let go, the hand on top leaves first and both arms open and go down close to the body.
  In 28 recorded ways there, of 24 people, the higher wrist stays 19 cm below the shoulders in the middle one, and the wrist comes 21 cm ahead of them, 36 at most. In 27 ways back, of 19 people, it never rises over them and comes 24 cm ahead, 33 at most. Ours is held to that: no hand over the shoulder, no wrist more than 35 cm ahead of the chest, and no more than 3 cm further ahead there than back.
- From the chin to folded arms the hand under the elbow gets out of the way first, and only then the arm that was at the chin bends down over it; back again it is the other way round. No search runs meanwhile: it took the hand to the wrong side of the other arm.
- At rest the forearm on top is kept out of the hand under it, however the trunk turns.
- The hand on top lies on the other upper arm, above the hollow of the elbow, with the palm turned to it from the index to the little finger. The fingers bend as one, so that their tips make an arc, until the first of them meets the arm. That elbow goes no more than about 45 degrees ahead of the shoulder. The arm below rests on the shirt, and its fingers open as far as that shirt asks for, no finger alone. A few starts are tried and judged on the real skin with the weight on either leg, and then hand and forearm are put right by turns, because each moves the other.
- The hand at the chin keeps its fingers half closed and goes with the head alone, and the arm that props it comes after. It is put right on the head once it is where it rests, with the head turned to either side. Both forearms are kept out of the shirt by as much as the real skin says.
- A hand that rests holds one place: a point and two directions, chosen for the body once and kept as seen from what carries it, which is the cloth's own mix of bones on the trunk, the other hand, upper arm or forearm, or the head. In every tick the arm is solved for that place, so the shoulder and the forearm take up what the body does and the hand does not slide. Only the cloth coming out or in moves it, slowly, and not before the hand is there. The cloth is measured where the hand is laid, not where the arm happens to be. What the arm went round on its way is let go of as the hand arrives.
- A hand is put on its place only once it is beside it: drawn there from further off, the forearm went straight through the trunk or the other arm. Until then it goes round: past the hip to the back, and under an elbow only once that arm is up. While either arm is on its way, the one below waits rather than go further into the other.
- Cloth goes over the bones as legs and trunk move, and the skin of an elbow as that arm bends and turns. Both are measured on each body, and the place goes along. The hand under an elbow turns about the very skin that touches.
- An elbow is kept out of the shirt by its real width, put right by what was measured on each body.
- Every hold is judged as it is lived in, with the last push that takes an arm out of the body.
- Until somebody's fit is known their arms hang loose: they breathe, look and shift their weight, and draw only pieces with both hands down. From the next change on they rest anywhere.
- A kept fit is used only if the version of the code, the body and the clothes are the same, by 60 points of each to 0.1 mm. Else it is worked out again. The marks are of the bodies the page builds, with the neck fitted to the head.
- What is worked out while people are on screen never moves a hand that rests. With their next change both hands come down, the new fit is taken there, and the arms go over to it in 0.6 s. The group is not started again.
- The file has only numbers worked out from a body, nothing of a recording.
- An arm let go turns at most 2.8 radians a second at shoulder and elbow together.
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
| Two thirds of the weight on one leg | 47 % of the time, 50 people ([StayStill](https://zenodo.org/records/18741736), our own reading) | 38 % at 30 years, 15 % at 72 |
| At least 15 % of the weight goes over | 4.3 to 26.4 times a minute, middle 11.9 (the same) | 15 at 30 years, 10 at 72 |
| The arms change what they do | 3.4 to 20 times a minute, middle 10.5, every gesture counted (the same) | from one rest to another 5.4 times a minute; gestures inside a piece are not counted |
| Five and ten seconds with no change of arms | 59 and 42 of 100 (the same) | 60 and 37, in 24 people for a minute each |
| Three or more changes of arms in five seconds | 4 of 100 (the same) | 0.1 |
| Turning half round, 20 to 40 years | 2.95 to 4.31 steps, 1.7 to 3.1 s, head up to 17 to 22 degrees ahead of the chest ([PMC8074235](https://pmc.ncbi.nlm.nih.gov/articles/PMC8074235/), fast to slow) | see the report of `life-check.ts turns` |
| The same past 65 | 3.38 to 4.81 steps, 2.2 to 3.2 s, 9 to 19 degrees | the same |
| Fastest hand in a turn, against shoulders and neck | 0.38 to 1.39 m/s, middle 0.62, most 1.98 (StayStill, 34 turns of 35 to 77 degrees by 13 people, our own reading) | most 1.98 in 8 groups turning up to 165 degrees |
| Upper back in a move of the neck | takes part in every direction, less than the neck ([Man Ther 2013](https://doi.org/10.1016/j.math.2013.03.002)) | 0.28 of a look down, 0.36 of a look aside |

In a turn towards a ball behind, our heads go 33 to 62 degrees ahead of the chest, more than the study: held to its numbers, a blind judge saw heads carried round by the body.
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
node tools/life-slip.ts hip 0 30          # how far resting hands go over what they lie on in any second
node tools/life-touch.ts [gl]           # the page on a phone-sized screen
```

What came out of a scenario is kept in `out/life/records.jsonl`, outside git: commit, group, seeds, seconds, result and the command that gives it again.

```sh
node tools/life-record.ts wait 0 20     # nothing happens; the group is 0 to 7
node tools/life-record.ts turn 4 15     # a ball rolls behind them
node tools/life-record.ts behind 0 16   # everybody keeps both hands behind the back; also hip, cross, face and beside
node tools/life-record.ts hip bodies 8  # a lean, an average and a heavy person instead of a group
```

It passes when nobody falls, no planted foot slides a millimetre and no hand goes deeper than 3 mm into cloth, bare skin or the other arm, and no resting hand is more than 8 mm off.
It is measured on the finished person in shirt and trousers, in the pose of that moment (`tools/worn.ts`, `cloth-gap.ts`).

`src/life/dressed*.test.ts` and `slip*.test.ts` hold the limits for hands that rest, on the finished skin and clothes:
every hold on a lean, an average and a heavy body from 5 to 11 s, nothing deeper than 5 mm, and on the hip the heel of the hand, the knuckles and every fingertip no more than 8 mm off;
and in the page's own three people for 30 s, no hand that goes more than 5 mm in any second over what it lies on.
The worst of each, before and after hands kept one place:

| | Deepest, before | after | Slides within a second, before | after |
| --- | --- | --- | --- | --- |
| Hips | 2.6 mm | 3.5 mm | 79 mm | 4.8 mm |
| Hands behind | 14.1 mm | 2.2 mm | 88 mm | 3.9 mm |
| Folded arms | not measured | 2.4 mm | 11 mm | 3.4 mm |
| Hand at the chin | 8.6 mm | 5.0 mm | 74 mm | 3.2 mm |

On the hip the palm hung in the air before: heel up to 20 mm off, knuckles 28 and fingertips 15. Now that is 2, 6 and 5 mm.
Two more groups take up holds by themselves, one while it waits and one in the middle of a turn: once a hand is there it is in nothing by more than 5 mm (4.1 at most; 30 before).
The page's three people also take up every hold from hanging arms: on the way there and back no arm goes further than 15 mm into cloth, skin or the other arm (9 at most), nor stays deeper than 5 mm for longer than 0.35 s. That is looked at 30 times a second.
As arms fold and come down, the hand below is never more than 3 mm in the other arm (1.1 at most), the highest hand stays 5 cm under the shoulder, and the furthest wrist comes 16, 22 and 19 cm ahead of the three chests there and 20, 20 and 21 cm back.
Behind the back the heaviest of a thousand groups does it too, 142 kg: 9 mm at most, and once there one hand is no more than 10 mm off the back (2.7 at most).
The scenarios are simulated: the page and a real phone are not part of them.

## Limits

- The shirt hangs free from the chest to the hip, so it turns with the chest while the hand on the hip stays with the pelvis. The cloth shears under the hand, and no hand that keeps its form can follow all of it: the best one still slides 4 to 8 mm over some part of the shirt in a second. Ours goes at most 9 mm there in any second, against 5 in the other holds. The tip of the thumb, furthest up, slides up to 34 mm. A real hand would hold the cloth in place. Ours does not pull it along.
- In folded arms the back of the lower hand can be pressed up to 7.3 mm into the forearm over it, for as long as the hold lasts. In the 18 people of groups 2 to 7 that is one, the second of group 2, with the left arm on top; the heavy man of `life-hands.ts` comes to 6.9. From the front, from both sides and from above it looks like an arm that rests on a hand.
- On the way to a hold a hand may brush cloth, skin or the other arm by up to 15 mm, for at most 0.35 s.
- Nothing was tried on a real phone.

The page is `?view=life`.
`&n=3` gives another three, `&t=4` one moment, `&measure=3` the cost on this device, `&prova=1` the blind pairs.
