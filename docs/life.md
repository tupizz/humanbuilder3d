# Life

What people do when nobody tells them anything.
Stage 1: three people wait, each in their own way, and each notices a ball.

## The pieces

| File | What it answers |
| --- | --- |
| `src/life/stance.ts` | Which leg carries, for how long, where the free foot and the hands go. |
| `src/life/notice.ts` | What somebody knows, and when they come to know it. |
| `src/life/attend.ts` | Where they look, and how much of chest, hips and feet goes with the head. |
| `src/life/life.ts` | Calls the three in order, fills the `Ask` and writes `now.why`. |
| `src/life/manner.ts` | What stays the same in one person: how they turn, how stiff the neck is, which hands they have. |
| `src/life/ease.ts` | `atEase(person)`: the angles of one still rest, for pages and sheets. It is solved once, without the engine: about 3 ms each here. |
| `src/life/look.ts` | `EYES_ALONE`: the eyes turn at most 15 degrees, then the head comes along. |
| `src/life/chance.ts` | Waits with a long tail, one stream of draws for each part of each person. |
| `src/life/cast.ts`, `ball.ts`, `waiting.ts` | Who waits and where, the ball, and all of them on one clock of 1/60 s. |
| `src/motion/ask.ts`, `stand.ts`, `arms.ts` | The door to the engine, the small steps, the named rests of an arm. |
| `src/viewer/body/builder.ts` | The only place where a page asks for a body, the same in every tab. `src/viewer/life/figure.ts` poses it between two ticks. |

Life never names a joint, a bone or a footstep.
It asks for headings, a share of weight, a place for the free foot and a named rest, and the engine does it or says why not in `Mover.told`.
An empty `Ask` puts everybody in the same places as no `Ask`: `src/motion/golden.test.ts` holds that.

## Rules

- Everybody answers to the tick before, so their order never matters.
- One new thing in two seconds, and no change of weight within 1.5 s of a look. A ball may break in.
- Every wait is a long-tailed draw. No noise on any joint: sway is 3 mm of the whole body, filtered.
- The head takes the whole angle to the side while there are no eyes, and 0.8 of it downwards.
- Half a turn is never asked for in full, only 165 degrees, so that head and feet always agree on the way round.
- Resting on a leg, the spine curves back past level: shoulders 4.3 degrees against hips of 4.5, chest turned 2.7 away, head level.
- A look to the side beyond 8 degrees goes 0.36 through the back (0.42 past 65), the hips joining a little from 35. A look at the floor bends the back by up to 7 degrees.
- Turning, no planted foot points more than 40 degrees from the hips: the foot left behind lifts its heel and turns on its ball.
- People side by side set off with different feet, unless one of them rests on that foot: the free one always goes first.
- Each person has three hands, two hanging at a time and never alike. They stay while walking.
- A foot that lands takes the load at 2 m/s across the floor, never at once.
- Who cares less about the ball notices it later as a rule, not always.
- Hands change their rest by themselves now and then, and in a turn the arms trail the chest.
- After looking elsewhere for a while, somebody turned away from their first direction goes back to it.

## Numbers

| What | Published | Ours |
| --- | --- | --- |
| Hips across when standing | 0 to 5.6 degrees, median 2 ([PMC10229507](https://pmc.ncbi.nlm.nih.gov/articles/PMC10229507/), on both feet) | 4.5 on one leg, 3.2 past 65 |
| Turning half round, 20 to 40 years | 2.95 to 4.31 steps, 1.7 to 3.1 s, head up to 17 to 22 degrees ahead of the chest ([PMC8074235](https://pmc.ncbi.nlm.nih.gov/articles/PMC8074235/), fast to slow) | see the report of `life-check.ts turns` |
| The same past 65 | 3.38 to 4.81 steps, 2.2 to 3.2 s, 9 to 19 degrees | the same |
| Upper back in a move of the neck | takes part in every direction, less than the neck ([Man Ther 2013](https://doi.org/10.1016/j.math.2013.03.002)) | 0.28 of a look down, 0.36 of a look aside |

In a turn towards a ball behind, our heads go 33 to 62 degrees ahead of the chest, more than the study: held to its numbers, a blind judge saw heads carried round by the body.
We found no published shoulder line for somebody resting on one leg, so the 4.3 degrees are our own choice.
So are how long each rest lasts, every angle of arms and hands, the hold of a look, the small steps, and how much people care.
Reaction, order of the turn and 87/13 on one leg come from studies, by way of the plan.

## How to look at it

```sh
node tools/life-film.ts wait            # a minute at four times the speed, out/life/wait.mp4
node tools/life-film.ts turn            # a ball behind them on one side, then the other
node tools/life-film.ts turn --sheet 0.8,10,20   # the same as one picture of frames in order
node tools/life-check.ts                # rests, order of the turn, feet, force
node tools/life-touch.ts [gl]           # the page on a phone-sized screen
```

The page is `?view=life`.
`&n=3` gives another three, `&t=4` one moment, `&measure=3` the cost on this device, `&prova=1` the blind pairs.
