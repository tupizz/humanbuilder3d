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
| `src/life/chance.ts` | Waits with a long tail, one stream of draws for each part of each person. |
| `src/life/cast.ts`, `ball.ts`, `waiting.ts` | Who waits and where, the ball, and all of them on one clock of 1/60 s. |
| `src/motion/ask.ts`, `stand.ts`, `arms.ts` | The door to the engine, the small steps, the named rests of an arm. |
| `src/viewer/life/figure.ts` | The only place where the page meets a body and a head. New ones slip in here. |

Life never names a joint, a bone or a footstep.
It asks for headings, a share of weight, a place for the free foot and a named rest, and the engine does it or says why not in `Mover.told`.
An empty `Ask` gives the same bytes as no `Ask`: `src/motion/golden.test.ts` holds that.

## Rules

- Everybody answers to the tick before, so their order never matters.
- One new thing in two seconds, and no change of weight within 1.5 s of a look. A ball may break in.
- Every wait is a long-tailed draw. No noise on any joint: sway is 3 mm of the whole body, filtered.
- The head takes the whole angle to the side while there are no eyes, and 0.8 of it downwards.
- Half a turn is never asked for in full, only 165 degrees, so that head and feet always agree on the way round.
- Who cares less about the ball notices it later as a rule, not always.
- Hands change their rest by themselves now and then, and in a turn the arms trail the chest.
- After looking elsewhere for a while, somebody turned away from their first direction goes back to it.

## Numbers

From studies, by way of the plan: reaction, order of the turn, 87/13 on one leg.
Our own choices, set by eye: how long each rest lasts, every angle of the arms, the hip drop of 4.5 degrees, the hold of a look, the small steps, how much people care.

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
