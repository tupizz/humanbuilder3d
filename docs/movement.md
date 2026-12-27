# Movement

## The pieces

- `src/motion/solver.ts`: one whole-body solver. An action states goals: pelvis, spine, where each foot goes and how it points, where each wrist goes, where the eyes look, and what to keep balanced over which floor point. It answers with anatomical angles inside the limits of `src/body/joints.ts`.
- An action is only a function of time that writes goals. Nothing is stored as a clip.

## Walking (`src/motion/walk.ts`)

- Step length follows leg length and Froude number, so short and tall people get different rhythms at the same speed; age and weight shorten the step, widen the base and lengthen the stance.
- Footsteps are fixed points on the floor. The stance foot turns about its heel, then lies flat, then turns about the ball, so it cannot slide.
- Pelvis height is solved so the stance knee bends as measured knees do; the swing leg follows the measured hip, knee and ankle curves, bent to leave and land on the planned steps.
- Pelvis turn, drop and sway, the rib cage turning against the pelvis, arm swing opposite to the leg and a gaze held ahead complete it.

The shape constants of the walk are fitted by `node tools/gait-tune.ts`, which writes them back into `walk.ts`.
After solving, a sole that would sink is raised and a leg that cannot reach its foot lowers the pelvis.

Where it stands against the 42 adults of the data: the hip stays within two standard deviations; knee and ankle are on average within about one, but leave the band around toe-off in most cases.

## How the next actions will use the same solver

| Action | Goals it writes |
| --- | --- |
| Run | footsteps with a flight phase (stance under half of the stride), pelvis on a spring-like arc, more trunk lean, bent elbows |
| Start and stop | the same footstep planner with a speed that changes; first step shifts the balance point to the stance foot before the other lifts |
| Turn | footsteps along a curve with their own heading; pelvis, rib cage, head turn in that order backwards (head first) through `gaze` |
| Crouch | two planted feet, pelvis goal goes down and back, `balance` over the middle of the feet bends the trunk by itself |
| Stairs of any height | footsteps whose height and length come from the step; pelvis follows the stance foot; swing clears the step edge |
| Pick up with one hand | hand goal at the object, `gaze` on it, pelvis down as far as the arm cannot reach, `balance` with the object as a load once lifted |
| Pick up with two hands | both hand goals on the object, squat or stoop from the reach, load in `balance` |
| Lift to the shoulder | hand goals along a path to the shoulder, pelvis and spine extending first, the shoulder girdle following the arm, load moving with the hands |
| Carry | the walk, with the load in `balance`, the trunk leaning away from it and the carrying arm held by hand goals instead of swinging |

## Not there yet

The solver does not keep limbs out of the body or out of each other, the fingers have no grasp goals, and balance is static: it moves the pelvis over a point and knows nothing of momentum.
