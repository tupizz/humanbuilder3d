# Body surface: what was chosen and why

## The experiment

Shoulder, chest, upper back and upper arm were built twice, for a lean and a heavy person, with the arm down and raised.

- **A, anatomy first.** An anatomy field (muscles as volumes from origin to insertion, fat as depots) is built for the person, and a fixed quad cage is fitted onto it.
- **B, direct surface.** The cage is shaped directly from the girths, with no anatomy underneath.

## What the pictures showed

At rest A wins clearly. B is a smooth mannequin whose lean and heavy versions differ only in size.
A shows deltoid, chest, the furrow of the spine and the edge of the back muscles, and its heavy person has a different shape, not a bigger one.

For movement the hypothesis behind A was only half right. Fitting the surface again against posed anatomy tore and lumped the armpit of the heavy person with the arm up, because rays that start inside the trunk hit the arm in one pose and the flank in the next.
So the pose correctives are not refits: each is computed from the skinned surface itself (volume-keeping blend, muscle bulge, relaxation and a contact plane at hinge folds) and stored as a morph with the joint angle that drives it.

## What is built

1. A quad cage of rings and junctions, one Catmull-Clark subdivision, always the same topology.
2. Each vertex walks a ray from inside the body until it meets the anatomy field.
3. The named rings are scaled until a tape (convex hull perimeter) reads the girth that `measure(person)` asks for.
4. One small radial factor makes the closed volume match weight over density.
5. Skin weights from the cage, softened, four bones per vertex; twist bones in the forearm and upper arm; eleven corrective morphs.

## Limits

Muscles change the shape at rest but slide under the skin only as far as the bones carry them.
Skin does not crease, fat does not jiggle, and self contact is handled only at elbow, knee and hip folds.

The correctives wait for a deep bend (knee past 70 degrees, hip past 45, elbow past 60): a correction computed for a closed joint dented the skin when a part of it was applied half way. Walking stays below that, so the page computes none.

The trunk is still too wide and deep where the arms join it (average man: chest breadth 35.8 cm against a surveyed 28.9 ± 1.8). The tests carry this as an expected failure.
