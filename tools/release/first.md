The first version on npm. It makes 3D people for three.js in the browser from a few numbers.

- **Create people** from a seed, with the height, weight, age, sex, skin, face and hair you choose. They are adults from 18 to 90.
- **Movement**: they stand, walk, run, turn, crouch, take the stairs, and pick up, carry and put down a box.
- **Life**: they breathe, blink, look at things and at each other, and show how they feel.
- **Characters**: one small file or one link holds a whole person with clothes, a mood and something to do. Eight come with the library.
- **Builder**: an editor for characters, with its own 3D preview, that goes into any page.
- **Many of them**: far away they get simpler by themselves, and a crowd of simple people is drawn in two calls.

It needs three.js 0.187 or 0.188 and a `WebGPURenderer`, which also runs where there is only WebGL 2. It was tried in Chrome on a Mac. No phone has been measured yet.

The [documentation](https://humanbuilder3d.vercel.app/docs) begins with five minutes from an empty folder to a person who walks.
