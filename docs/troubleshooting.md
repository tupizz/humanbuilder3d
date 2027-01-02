# When something goes wrong

## Nothing shows

Look at the console first.
If it says that the canvas is 0 pixels high, give it a height in CSS:

```css
canvas { display: block; width: 100%; height: 100vh; }
```

If it says nothing, check these:

- `people.object` is in your scene: `scene.add(people.object)`.
- `people.update(ms)` runs before every picture.
- The camera looks at the people. They stand on the floor at `y = 0`, and one unit is one meter.

## `humanbuilder3d needs WebGPURenderer`

Your renderer is a `WebGLRenderer`. [webgl-renderer.md](webgl-renderer.md) says how to change it.

## `The worker of humanbuilder3d did not start`, or a `.bin` file `could not be fetched`

Your bundler or server did not take the files of the library along.
Copy them to your public folder and pass `base`, as [serving-files.md](serving-files.md) shows.
If you copied them before and it stopped after an update, the folder is from the older version: copy `dist/data` again, and `dist/worker.js` too if your site serves it.

## The shadow under the chin is too short, or its edge is ragged

three.js starts with a coarse shadow over a wide area, too coarse for a face.
Make it finer, and draw it only where the people are:

```ts
const sun = new THREE.DirectionalLight('#fff', 3)
sun.position.set(2, 4, 3)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 1, far: 10 })
scene.add(sun)
```

[Light and shadow](guide/light.md) says what each setting does.

## `height is 168, outside 1.4 to 1.92`

Heights are in meters. The error names the range for this person, and [parameters.md](parameters.md) lists all of them.

## `Give two of weight, fat and muscle, not all three`

The third follows from the other two.

## Several people take a while to appear

They are made one after the other, in a worker, so the page stays free.
Show each one as it is ready:

```ts
for (const seed of [1, 2, 3]) people.add({ seed }, { at: [seed - 2, 0, -1] }).catch(console.error)
```

[Several people and distance](guide/many.md) has more about this.

## The memory keeps growing

Taking `human.object` out of the scene does not free it. Use `people.remove(human)`, and `people.dispose()` when the scene ends.

## The same person looks different after an update

The same options give the same person within one version.
A new version may draw them another way.
A saved [character](character.md) stays the same person.
