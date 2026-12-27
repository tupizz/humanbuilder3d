# Body surface: what was chosen and why

## The first experiment and why it was replaced

The first surface fitted a fixed cage onto an anatomy field (muscles and fat as volumes) by casting a ray from inside each limb.
Reviewed at full size the result was a mannequin: legs broke backwards behind the knee, the trunk was a box and the buttock a shelf.
The cause was the method, not the numbers.
A ray from a bone onto a smooth union of volumes, sampled by a coarse cage, gives tubes with lumps, and nothing in it says where a silhouette has to run.

## What is built now

The surface is drawn as named cross-sections (`src/body/sections.ts`).

- Each leg has sixteen levels from the groin to the ankle bones, and each arm fifteen. A level says how far the skin reaches from the bone in front, outside, behind and inside, and on the diagonals where anatomy needs it (beside the kneecap, the hollow behind the knee, the two heads of the calf, the Achilles tendon).
- The trunk has eleven levels. Each is an outline with its own breadth, front and back, and marks for the spine furrow, chest, breasts, shoulder blades and trapezius. The front and back of the levels draw the curves of the spine.
- Muscle and fat move these sections.

Then, for every person:

1. A quad cage goes through the sections, and one Catmull-Clark subdivision refines it, always with the same topology.
2. A tape (convex hull perimeter) scales the measured rings to the girths, and calipers set the breadth and depth of chest, waist and buttock.
3. One small radial factor makes the closed volume match weight over density.
4. Skin weights come from the cage, softened, four bones per vertex, with twist bones; corrective morphs are computed from the skinned surface itself.

The garment is a tank top and shorts. Their borders are rings of the cage, so they are clean curves.

## Limits

Muscles change the shape at rest but slide under the skin only as far as the bones carry them.
Skin does not crease, fat does not jiggle, and self contact is handled only at elbow, knee and hip folds.
The chest circumference can fall short of the survey's when its breadth and depth are held, since a tape there also rounds the back muscles.
