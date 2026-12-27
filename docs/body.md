# Body surface: what was chosen and why

## The first experiment and why it was replaced

The first surface fitted a fixed cage onto an anatomy field (muscles and fat as volumes) by casting a ray from inside each limb.
Reviewed at full size the result was a mannequin: legs broke backwards behind the knee, the trunk was a box and the buttock a shelf.
The cause was the method, not the numbers.
A ray from a bone onto a smooth union of volumes, sampled by a coarse cage, gives tubes with lumps, and nothing in it says where a silhouette has to run.

## The second, and why it was replaced

Named cross-sections, scaled ring by ring to tape and calipers, gave the right numbers and the wrong person.
A horizontal ring cannot hold a line that runs across it, so the hip was a pair of shorts on two legs, the belly a lampshade and the shoulder a coat hanger.

## What is built now

1. **Cage** (`cage.ts`). One quad cage for everybody. Its edges run where the body has lines: the loops of the leg start on the groin line, three close loops hold the fold under the buttock, and the arm starts from an opening between collarbone, shoulder blade and ribs. One Catmull-Clark subdivision refines it.
2. **Base** (`hip.ts`, `surface.ts`, `sections.ts`). The pelvis is read as level outlines and the thigh as outlines round its own axis; the two pass into each other between the crotch and the hip bone. A heavy belly is a dome whose rows go round it, down to the crease it rests in.
3. **Named curves** (`form.ts`). Groin, cleft, fold, collarbone, armpit walls, spine furrow and shoulder blade are chains of cage edges that ask to lie somewhere else than the base.
4. **Smoothest skin through them** (`fair.ts`). A linear solve whose matrix is the same for everybody, factored once. Lines one column wide are asked for a little more, because subdivision flattens them.
5. **Fit** (`build.ts`). Four times the finished mesh is measured the way the survey does, and breadths, depths, girths and squareness are turned until they meet. Volume is closed inside every round, only by thickening fat along the normals. A person much heavier or lighter than their sizes say moves by a share of the survey's residual deviation instead of growing a coat of fat.
6. **Weights** are drawn on the cage by row and column, the same for everybody, and spread over the skin once.
7. **Raised arm** (`raise.ts`, `correctives.ts`). Skin between the ribs and the middle of the upper arm is an elastic sheet round a fixed volume (as-rigid-as-possible with smooth rotations). It is solved on the cage for the arm going up in front, at the side, and at the side turned outwards, at 60, 90, 120, 150 and 178 degrees, each height from the answer below it. The floor of the armpit is then rounded, no edge is left stretched past twice its length and no fold is left closed. The difference to plain skinning is a pose shape, and poses in between mix the nearest ones. The deltoid swells as it shortens. Collarbone and shoulder blade take 47 degrees of a fully raised arm, less than the 60 of the textbook: with all 60 the joint moved four centimetres inwards and pressed the deltoid against the neck. In the last degrees of the forward raise the outline beside the neck still has a dip of up to 10 mm.

   Where the skin stretches this much the screen cannot turn its normals with the bones, so `live.ts` takes them from the posed skin every frame, only round a raised shoulder.

   Before this, pectoral and latissimus were two strings the skin stood up along. Above 120 degrees the arm left the shoulder as a hook.

`probes.ts` measures on the finished mesh what critics named. The rules a body does not meet yet are listed by name in `body.test.ts` and fail there the day they are met, so the list can only shrink.

## Limits

An arm raised halfway between front and side mixes shapes solved for the two, and the floor of the armpit stretches there up to 2.9 times (arm forward and 60 degrees out).
Muscles change the shape at rest but slide under the skin only as far as the bones carry them.
Skin does not crease, fat does not jiggle, and self contact is handled only at elbow, knee and hip folds.
The buttock still reads as a plate in profile, and the lower end of the cleft as a square notch.
The deltoid ends in a visible step on the outer arm.
The survey's breadth of the chest leaves out the muscles beside it, so the outline is drawn two to six percent wider; that share is a guess.
The stand-in head holds more litres than a head does; with a real one the body has to take them up.
