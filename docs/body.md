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
7. **Raised arm** (`correctives.ts`). Pectoral and latissimus are two strings from the ribs to the upper arm; the skin stands up along both and sinks between them.

`probes.ts` measures on the finished mesh what critics named. The rules a body does not meet yet are listed by name in `body.test.ts` and fail there the day they are met, so the list can only shrink.

## Limits

Muscles change the shape at rest but slide under the skin only as far as the bones carry them.
Skin does not crease, fat does not jiggle, and self contact is handled only at elbow, knee and hip folds.
The buttock still reads as a plate in profile, and the lower end of the cleft as a square notch.
The deltoid ends in a visible step on the outer arm.
The survey's breadth of the chest leaves out the muscles beside it, so the outline is drawn two to six percent wider; that share is a guess.
The stand-in head holds more litres than a head does; with a real one the body has to take them up.
