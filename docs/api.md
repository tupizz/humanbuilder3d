# API

<!-- Written by tools/library/reference.ts from the code. Change the comments in src and run it again. -->

`humanbuilder3d/three` has everything on this page but `early`, the crowd and the cast.
`humanbuilder3d/early` has only that, and does not load three.js.
`humanbuilder3d/crowd` has the crowd and its lists, and `humanbuilder3d/crowd/lists` the lists alone, without three.js.
`humanbuilder3d/cast` has the cast, without three.js.
`humanbuilder3d` has only characters and the record of a person. It draws nothing and also runs in a worker or in Node.

The options of a person, with their ranges, are in [parameters.md](parameters.md), and what a character holds is in [character.md](character.md).

## People in a scene

### People

The people of one scene, and the worker that makes them.

#### people.object

Everybody. Add it to your scene.

```ts signature
readonly object: THREE.Group<THREE.Object3DEventMap>;
```

#### People.create

Opens the data files, about 6 MB, and is ready to add people.

```ts signature
static create(options: PeopleOptions): Promise<People>;
```

```ts
const people = await People.create({ renderer, camera }); scene.add(people.object)
```

#### people.bring

Gets the data of a movement before the first order for it. Walking and running are here from the start.
Use `'gesture'` for all three gestures or load `'wave'`, `'talk'` or `'point'` separately.
The first order for a movement also loads any data it needs.

```ts signature
bring(what: 'stairs' | 'crouch' | 'gesture' | 'wave' | 'talk' | 'point'): Promise<void>;
```

```ts
await people.bring('crouch')
```

#### people.humans

Everybody here, by `id`.

```ts signature
get humans(): ReadonlyMap<string, Human>;
```

#### people.add

Makes somebody and puts them in the scene. Without a `seed` everybody added is somebody else, in the same order every time.
A character comes dressed, with their mood on their face, and begins what they do. `clothes` in the options goes before theirs.

```ts signature
add(who?: PersonOptions | Person | Character, options?: AddOptions): Promise<Human>;
```

```ts
const ana = await people.add({ seed: 7, sex: 'female', height: 1.68, weight: 64 }, { at: [1, 0, 0] })
```

#### people.prepare

Makes people ahead of time, with their materials compiled and everything on the graphics card, so that `add` or `change` with the same person and clothes shows them at once.
Each of them is used once. The last three are kept, or as many as you ask for in one call. Options need a `seed` here.

```ts signature
prepare(who: readonly (PersonOptions | Person)[], { scene, clothes, sooner, progress, signal }?: PrepareOptions): Promise<void>;
```

```ts
await people.prepare([{ seed: 7 }, { seed: 8 }], { scene, progress: ({ share }) => console.log(share) })
```

#### people.hold

Gets one human ready to follow a finger: from then on `change` shows about how they will look within a few hundredths of a second, and the exact body once the finger rests.
Hair, skin and clothes only go along until then. It takes a worker of its own, which needs about half a second to open its files unless `People.create` was told `hold`, and one human at a time.

```ts signature
hold(human: Human): void;
```

```ts
people.hold(ana); addEventListener('pointermove', (e) => people.change(ana, { weight: 55 + e.clientX / 40 }))
```

#### people.change

Changes what you name about a human and keeps the rest, in the same place. The old body stays until the new one is made, and then what they were doing ends.
Whoever has something in their hands keeps the old body until it is on the floor, and only then does the promise end.
Where only colors change the body stays: the next picture shows them, and whatever they do goes on.
Omit `clothes` or pass `null` to keep the current outfit.
When only the cut changes, pass the scene to compile the new materials before the swap.
Give a whole `Person` and somebody else stands there. Of several changes asked for in a row only the last one shows, with all of them in it.

```ts signature
change(human: Human, what: Omit<PersonOptions, 'seed'> | Person, clothes?: Clothes | null, scene?: THREE.Scene): Promise<void>;
```

```ts
await people.change(ana, { weight: 72, hair: { style: 'bob' } }, { shirt: '#7a2e2e' })
```

#### people.update

Moves everybody to this moment. Call it once a picture, before rendering, with the milliseconds that `setAnimationLoop` gives.
After a long pause they go on from where they were.

```ts signature
update(ms: number): void;
```

#### people.step

Moves everybody on by some seconds, for games that keep their own time. Use this or `update`, not both.
Whoever is in no picture goes on like the others, and costs little: their skin, clothes and lids wait for the first picture that shows them or their shadow.

```ts signature
step(seconds: number): void;
```

#### people.remove

Takes somebody out of the scene and frees what they used.

```ts signature
remove(human: Human): void;
```

#### people.dispose

Removes everybody and ends the workers.

```ts signature
dispose(): void;
```

### Human

Somebody in the scene. `people.add` makes them.

#### human.id

The name they were given, or `human-1`, `human-2` and so on.

```ts signature
readonly id: string;
```

#### human.object

Moves with the person. Its own place is where they were put, so read `at` to know where they are.

```ts signature
readonly object: THREE.Group<THREE.Object3DEventMap>;
```

#### human.person

The whole record of this person. Pass it to `people.add` or `toQuery` to have them again.

```ts signature
get person(): Person;
```

#### human.shown

Whose body is drawn: `person`, or, while they follow a finger after `people.hold`, about who they are asked to become.

```ts signature
get shown(): Person;
```

#### human.clothes

The requested outfit, including pieces, patterns and color overrides. Read `human.character.clothes` for the full outfit with seed colors filled in.

```ts signature
get clothes(): Clothes;
```

#### human.character

All of them as they are now, for a file or a link: their name, body, clothes, what their face shows and what they go on doing. Where they stand, and a walk to some place, belong to the scene.
A wave keeps its width. Its hand and walking speed, the turn in a conversation and a pointing target belong to the scene.
It throws a `CharacterError` for somebody made from a record with values that no character may have.

```ts signature
get character(): Character;
```

```ts
localStorage.setItem('ana', writeCharacter(ana.character))
```

#### human.ready

Waits until their clothes and lids move as they will from then on. That is so from the start for whoever was prepared without `sooner`, unless they were asked for before they were ready.

```ts signature
get ready(): Promise<void>;
```

#### human.at

Where they are now, on the floor between their feet, in the space of `people.object`.

```ts signature
get at(): Vec3;
```

#### human.center

Where the body in the picture is, in the same space as `at`, which can be a sixtieth of a second ahead of it. A camera that follows `center` keeps a runner steady.

```ts signature
get center(): Vec3;
```

#### human.facing

The way they face, in radians: 0 along +Z, a quarter turn along +X.

```ts signature
get facing(): number;
```

#### human.speed

Meters a second.

```ts signature
get speed(): number;
```

#### human.doing

What the body does: `'stand'`, `'walk'`, `'run'`, `'crouch'`, or `'up'` and `'down'` on stairs.

```ts signature
get doing(): Doing;
```

#### human.stairs

Experimental. The flights that `do('stairs')` made, for drawing them.

```ts signature
get stairs(): readonly Flight[];
```

#### human.has

What they have, from the moment they go for it until it lies on the floor again. The drawing of it is yours: put it there after every `people.update`, and leave it where it was when this is undefined.

```ts signature
get has(): Held | undefined;
```

```ts
const crate = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.28, 0.28), new THREE.MeshStandardMaterial({ color: '#b8956a' }))
crate.visible = false
scene.add(crate)
studio.onFrame(() => {
  if (!ana.has) return
  crate.visible = true
  crate.position.set(...ana.has.at)
  crate.quaternion.set(...ana.has.turn)
})
const job = ana.do('take', { thing: { size: [0.34, 0.28, 0.28], mass: 8 } })
if (await job.done === 'interrupted') console.log(job.error?.message)
await ana.do('walk', { to: [0.6, 0, 0.6] }).done
await ana.do('put').done
```

#### human.do

Tells them to do something, in place of what they were doing.

```ts signature
do<A extends Action>(action: A, ...[how]: Args<Actions[A]>): Job;
```

```ts
await ana.do('walk', { to: [2, 0, 3] }).done
```

#### human.look

Eyes and head follow a target. `null` gives them back to the person.

```ts signature
look(at: Look | null): void;
```

#### human.feel

Shows on their face how they feel, from there on: `'calm'`, `'smile'`, `'grin'`, `'laugh'`, `'attention'`, `'doubt'`, `'worry'` or `'tired'`, from 0 to 1 strong. `null` gives the face back its rest.
Their mouth is fitted for it once they are near, away from the page, which takes about a second, and again when their body changes meanwhile.
Whoever is less than 560 pixels of the screen tall rests their face, and takes the feeling up again above 620. That is from head to feet, with what the picture cuts off.

```ts signature
feel(mood: Mood | null, amount?: number): void;
```

```ts
ana.feel('laugh', 0.8)
```

#### human.place

Puts them somewhere else at once, standing. Not with something in their hands: that has to be put down first.

```ts signature
place(spot: Spot): void;
```

#### human.stop

Stops walking and stands.

```ts signature
stop(): Job;
```

### early

Starts the workers and gets the data files, while three.js and your scene are still on their way. The next `People.create` with the same options goes on from there.

```ts
import { early } from 'humanbuilder3d/early'; early()
```

```ts signature
function early(options?: WorkshopOptions): void;
```

### PeopleOptions

```ts signature
interface PeopleOptions extends WorkshopOptions {
  // The renderer that draws the scene. It must be a WebGPURenderer, which also runs on WebGL 2.
  renderer: THREE.WebGPURenderer;
  // People look at it now and then, as they do at somebody watching.
  camera?: THREE.Camera;
  // Told how far the files are.
  progress?: (progress: Progress) => void;
  // Somebody will be held as soon as they are there: the worker for `people.hold` gets ready while the first person is made, so that the first touch is answered.
  hold?: boolean;
}
```

### AddOptions

```ts signature
interface AddOptions extends Spot {
  // Name to find this human by in `people.humans`.
  id?: string;
  // Omit this or pass `null` to use the character's outfit or the seed's default.
  clothes?: Clothes | null;
  // Stops the making of somebody nobody waits for any more.
  signal?: AbortSignal;
}
```

### PrepareOptions

```ts signature
interface PrepareOptions {
  // The scene they will stand in, with its lights: materials are compiled for these and for the camera that `People.create` was given. Without it they are only made.
  scene?: THREE.Scene;
  // The clothes they will be added with.
  clothes?: Clothes;
  progress?: (progress: Progress) => void;
  // Has them ready as soon as they can stand there, about a second sooner. How their clothes and lids move is learnt while they are shown: until `human.ready` they breathe and look round, but do not blink, and walking costs pictures.
  sooner?: boolean;
  // Stops it, and drops whoever was not ready yet.
  signal?: AbortSignal;
}
```

### Progress

How far something is that takes a while.

```ts signature
interface Progress {
  // What is being done now: the files come, somebody is made, their materials are compiled, or the graphics card takes them in.
  part: 'files' | 'person' | 'materials' | 'upload';
  // Share of the whole call that is done, from 0 to 1. It never goes back.
  share: number;
}
```

### WorkshopOptions

Where the worker and the data files come from, when not from the package itself.

```ts signature
interface WorkshopOptions {
  // Address of a folder with the files of `humanbuilder3d/data`, when they are served from somewhere else.
  base?: string | URL;
  // Makes the worker yourself, for pages that only allow workers from an address of their own. The file is `humanbuilder3d/worker`. It is called more than once, and must make a new worker each time.
  worker?: () => Worker;
}
```

### Clothes

A complete outfit from a character, with optional color overrides. Omitted clothes come from the seed.

```ts signature
interface Clothes {
  pieces?: CharacterClothes;
  shirt?: THREE.ColorRepresentation;
  trousers?: THREE.ColorRepresentation;
  shoes?: THREE.ColorRepresentation;
}
```

### Look

A place, somebody with an `at`, or an object of the scene.

```ts signature
type Look = Target | THREE.Object3D;
```

### Mood

What a face can show, from ease to tiredness.

```ts signature
type Mood = 'calm' | 'smile' | 'grin' | 'laugh' | 'attention' | 'doubt' | 'worry' | 'tired';
```

## A character

### createCharacter

Makes a character. Whatever the seed draws is written out, so that this stays the same person in later versions of the library.

```ts
const ana = createCharacter({ name: 'Ana', person: { seed: 7, sex: 'female', height: 1.68 }, clothes: { top: { color: '#7a2e2e' } }, mood: { name: 'smile', strength: 0.6 } })
```

```ts signature
function createCharacter(options: CharacterOptions): Character;
```

### readCharacter

Reads a character from the text of its file, or from an object that came from somewhere. It gives back a new object, and throws a `CharacterError` with every problem when something in it is not known.

```ts
const ana = readCharacter(await (await fetch('/ana.json')).text())
```

```ts signature
const readCharacter: (source: string | object) => Character;
```

### writeCharacter

The text of the file of a character.

```ts signature
const writeCharacter: (character: Character) => string;
```

### toLink

A whole character as the text of a web address, about 500 letters.

```ts
const address = `https://example.com/play?${toLink(createCharacter({ person: { seed: 7 } }))}`
```

```ts signature
const toLink: (character: Character) => string;
```

### fromLink

Reads the character in an address, in what `toLink` wrote or in an older link of the demo. The rest of the address does not matter.

```ts
const { name, person } = fromLink('?s=7&hr.style=bob')
```

```ts signature
function fromLink(address: string): Character;
```

### personOf

The record of the person of a character, for whatever takes a `Person`.

```ts
const eva = createCharacter({ person: { seed: 8 } }), older = createCharacter({ ...eva, person: changePerson(personOf(eva), { age: 70 }) })
```

```ts signature
function personOf({ person }: Character): Person;
```

### clothesOf

The clothes for `people.prepare` and `people.change`. The three colors can still be overridden separately.

```ts signature
function clothesOf({ clothes }: Character): {
  shirt: string;
  trousers: string;
  shoes: string;
  pieces?: CharacterClothes;
};
```

### characterSchema

The JSON Schema of a character file, as it also lies in the package at `humanbuilder3d/schema/character-2.json`. Files of version 1 have one of their own beside it.

```ts signature
const characterSchema: (version?: 1 | 2) => Record<string, unknown>;
```

### CharacterError

Says why a character cannot be read. `message` names every problem, and `problems` has them one by one.

#### why.problems

```ts signature
readonly problems: readonly Problem[];
```

### Problem

One thing that is wrong with a character.

```ts signature
interface Problem {
  // Where it is, such as `clothes.top.piece`; empty for the whole.
  path: string;
  // What stands there, cut short; undefined when nothing does.
  got?: string | number | boolean | null;
  // The names that are taken there, when there is a list of them.
  accepts?: readonly string[];
  // The name of that list which is written most alike, if one is near.
  nearest?: string;
  // All of it in one sentence for people. It holds what was handed in, so a page shows it as text and never as HTML.
  message: string;
}
```

### Character

A character as its file holds it. Make one with `createCharacter`, or read one with `readCharacter`.

```ts signature
interface Character {
  format: 'humanbuilder3d';     version: Version;
  name?: string;
  person: CharacterPerson;
  clothes: CharacterClothes;
  mood?: CharacterMood;
  move?: CharacterMove;
}
```

### Version

```ts signature
type Version = 1 | 2;
```

### CharacterOptions

What `createCharacter` takes: a person and what is known about the rest.

```ts signature
interface CharacterOptions {
  name?: string;
  // options as `people.add` takes them, the record of somebody, or the person of another character
  person: PersonOptions | Person | CharacterPerson;
  // What you leave out, a garment or only its color, is as the seed draws it.
  clothes?: {
      [At in Place]?: Partial<Garment<At>>;
  };
  // `strength` is 1 when left out.
  mood?: {
      name: MoodName;
      strength?: number;
  };
  move?: CharacterMove;
}
```

### CharacterPerson

The person of a character, with every value written out. docs/character.md has the ranges.

```ts signature
interface CharacterPerson {
  seed: number;
  sex: number;
  age: number;
  height: number;
  fat: number;
  muscle: number;
  fatPattern: number;
  proportions: Proportions;
  posture: Posture;
  skin: Skin;
  origins: Origins;
  hair: CharacterHair;
  // Single features of the face. Version 2 has them all; in version 1 they are what was once set by hand, kept and not drawn.
  face?: Partial<Record<FaceTrait, number>>;
  // One side of the face against the other. Version 2 has it, and version 1 does not know it.
  sides?: Record<SideTrait, number>;
}
```

### CharacterHair

The hair of a character. `bald` is a style here, and nothing but `loss` may be left to the seed. The numbers belong to version 2, which has them all.

```ts signature
interface CharacterHair extends Partial<Traits['hair']> {
  type: NonNullable<HairOptions['type']>;
  style: NonNullable<HairOptions['style']> | 'bald';
  color: NonNullable<HairOptions['color']>;
  beard: NonNullable<HairOptions['beard']>;
  loss?: HairOptions['loss'];
}
```

### CharacterClothes

One garment for each place of the body. Trunk, legs and feet are always dressed.

```ts signature
interface CharacterClothes {
  top: Garment<'top'>;
  over?: Garment<'over'>;
  bottom: Garment<'bottom'>;
  socks?: Garment<'socks'>;
  shoes: Garment<'shoes'>;
}
```

### Garment

One garment, its color as `#rrggbb` and an optional pattern.

```ts signature
type Garment<Place> =
  // top
  | { piece: 'tshirt'; color: string; pattern?: 'stripes' | 'plaid' | 'blocks' } | { piece: 'turtleneck'; color: string; pattern?: 'stripes' | 'plaid' | 'blocks' }
  // bottom
  | { piece: 'trousers'; color: string; pattern?: 'stripes' | 'plaid' | 'blocks' } | { piece: 'shorts'; color: string; pattern?: 'stripes' | 'plaid' | 'blocks' }
  // socks
  | { piece: 'ankle'; color: string; pattern?: 'stripes' | 'plaid' | 'blocks' } | { piece: 'knee'; color: string; pattern?: 'stripes' | 'plaid' | 'blocks' }
  // shoes
  | { piece: 'shoes'; color: string; pattern?: 'stripes' | 'plaid' | 'blocks' } | { piece: 'sneakers'; color: string; pattern?: 'stripes' | 'plaid' | 'blocks' } | { piece: 'boots'; color: string; pattern?: 'stripes' | 'plaid' | 'blocks' };
```

### CharacterMood

What a face shows, and how strongly, from 0 to 1.

```ts signature
interface CharacterMood {
  name: MoodName;
  strength: number;
}
```

### CharacterMove

What somebody goes on doing, such as `{ name: 'walk', speed: 1.3 }`.

```ts signature
type CharacterMove =
  | { name: 'walk'; speed?: number }
  | { name: 'run'; speed?: number }
  | { name: 'wave'; width?: number }
  | { name: 'talk';  }
  | { name: 'crouch'; depth?: number };
```

## The cast

### cast

The eight, in an order that puts unlike people side by side.

```ts
for (const [i, { character }] of cast.entries()) await people.add(character, { at: [i - 3.5, 0, 0] })
```

```ts signature
const cast: readonly CastMember[];
```

### CastMember

One of the eight, and a color for the page around them.

```ts signature
interface CastMember {
  // Their name in small letters, as in the name of their file.
  id: string;
  character: Character;
  // A flat color for a card or a button of theirs, as `#rrggbb`.
  color: string;
  // The color of text on it, dark or light.
  text: string;
}
```

## What people do

### Actions

```ts signature
interface Actions {
  // Walks to a place and stops there, or in a direction until told otherwise. `speed` in meters a second; left out, this person's own pace.
  walk: {
      to?: Target;
      heading?: number;
      speed?: number;
  };
  // The same, running.
  run: {
      to?: Target;
      heading?: number;
      speed?: number;
  };
  // Waves until stopped or replaced. Width goes from 0 (small) to 1 (broad). Give a walking speed in m/s or continue an existing walk. At the destination the feet stop and the wave continues.
  wave: {
      width?: number;
      side?: 'left' | 'right';
      speed?: number;
  };
  // Points until stopped or replaced. Reads the target in world coordinates on each tick and turns to follow it.
  point: {
      to: Target;
  };
  // Gestures while talking until stopped or replaced. Start two people together with turns 0 and 1 to let them take turns.
  talk: {
      turn?: number;
  };
  // Turns on the spot toward a direction or a place.
  turn: {
      to: Target | number;
  };
  // Goes down and stays there until told otherwise. `depth` from 0 to 1. Not with something in their hands.
  crouch: {
      depth?: number;
  };
  // Experimental. A flight begins ahead of the person; draw it from `human.stairs`.
  stairs: {
      direction: 'up' | 'down';
      riser?: number;
      count?: number;
  };
  // Takes something from the floor before the feet: with both hands before the belly, on to a shoulder, or in one hand. Without `thing` it is the one they have, on its way from the belly to the shoulder. `side` is the right one unless told otherwise. What weighs too much ends the job at once, and so does a flight of stairs, up to half a meter from it: `job.error` says the limit, and what they were doing goes on. For the width and the depth of a box they stop first. A lift that is under way is finished whatever comes next.
  take: {
      thing?: Load;
      to?: 'belly' | 'shoulder' | 'hand';
      side?: 'left' | 'right';
  };
  // Puts down on the floor before the feet what they have. Not on stairs, nor within half a meter of them.
  put: Record<never, never>;
  // Stops and stands.
  stop: Record<never, never>;
}
```

### Action

```ts signature
type Action = keyof Actions;
```

### Job

Something a person was told to do.

```ts signature
interface Job {
  readonly action: Action;
  readonly status: 'running' | 'done' | 'interrupted';
  // Resolves with how the order ended and never rejects. Walking or running in a direction, crouching, waving, talking and pointing continue until stopped or replaced.
  readonly done: Promise<'done' | 'interrupted'>;
  // Why it could not be done: the files it needs did not come, and asking again asks for them again, or they could not get to the place. It ended as `'interrupted'`.
  readonly error?: Error;
  stop(): void;
}
```

### Doing

What the body does right now; `up` and `down` are on stairs.

```ts signature
type Doing = 'stand' | 'walk' | 'run' | 'up' | 'down' | 'crouch';
```

### Spot

Where somebody stands: meters, and the way they face in radians, 0 along +Z and a quarter turn along +X.

```ts signature
interface Spot {
  at?: Vec3;
  facing?: number;
}
```

### Target

A place in the world, or anything whose `at` is read again as it moves, such as another human.

```ts signature
type Target = Vec3 | {
  readonly at: Vec3;
};
```

### Vec3

Meters along x, y and z. `y` is up from the floor. To a camera that stands at +Z, as the one of the studio does at first, +X is on the right, and +Z comes toward it.

```ts signature
type Vec3 = readonly [x: number, y: number, z: number];
```

### Flight

A flight of stairs in the world: the foot of its first riser, the way it goes, and its measures in meters. A riser below 0 goes down.

```ts signature
interface Flight {
  readonly at: Vec3;
  readonly facing: number;
  readonly riser: number;
  readonly tread: number;
  readonly count: number;
}
```

### Load

Something to carry: meters across, up and deep as it stands before the person, and kilograms.

```ts signature
interface Load {
  readonly size: Vec3;
  readonly mass: number;
  // A ball and the like, which lies in the palm.
  readonly round?: boolean;
}
```

### Held

What somebody has, and where to draw it. `turn` is a unit quaternion, `[x, y, z, w]`.

```ts signature
interface Held {
  readonly thing: Load;
  readonly at: Vec3;
  readonly turn: readonly [x: number, y: number, z: number, w: number];
}
```

## A studio

### createStudio

Fills a canvas with a lit studio and starts drawing. The size follows the canvas on the page.

```ts signature
function createStudio(canvas: HTMLCanvasElement, { forceWebGL }?: StudioOptions): Promise<Studio>;
```

### StudioOptions

```ts signature
interface StudioOptions {
  // Uses WebGL 2 even where WebGPU is there.
  forceWebGL?: boolean;
}
```

### Studio

```ts signature
interface Studio {
  renderer: THREE.WebGPURenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  // Calls `update` before every picture with the time in milliseconds, and returns what takes it out again.
  onFrame(update: (ms: number) => void): () => void;
  // Points the camera at a place and shows this many meters of the world from top to bottom. The minimum width defaults to half the height. Once the visitor has touched the camera, `look` keeps their angle and ignores the degrees.
  look(at: readonly [number, number, number], height: number, degrees?: number, width?: number): void;
  // Moves the target and fits the new height and minimum width in meters. The minimum width defaults to half the height. Keeps the lens, lights, orbit and zoom. Where the picture is or was of a head, under 0.8 m, its shadow comes to reach as far as the new one. Before the first `look` there are none to keep, and it frames the picture as `look` does. Set `moving` during a transition to keep the previous zoom limit and shadow, and make one last call without it: only that call fits both to the new picture.
  follow(at: readonly [number, number, number], height: number, width?: number, moving?: boolean): void;
  // Stops drawing and gives back what the studio made. People and whatever else you added are yours to dispose of, before this.
  dispose(): void;
}
```

### lamps

Adds the two lamps of the studio to `scene`. Call `hold` and `aim` once before the first picture. A `softness` below 1 draws the edge of the shadow with less work and more grain.

```ts signature
function lamps(scene: THREE.Object3D, softness?: number): Lamps;
```

### Lamps

```ts signature
interface Lamps {
  // The bright lamp, the one with a shadow.
  key: THREE.DirectionalLight;
  // The lamp from behind, without a shadow.
  rim: THREE.DirectionalLight;
  // Says how much of the world the shadow holds: a head, a person or a group, and half its width in meters where that is not enough.
  hold(what: 'head' | 'person' | 'group', half?: number): void;
  // Puts both lamps around `target`, turned by `turn` radians. Give `scene.environmentRotation.y` the same number, and the room turns with them.
  aim(target: THREE.Vector3, turn?: number): void;
  // Takes both lamps out of the scene and gives back what they made.
  dispose(): void;
}
```

### room

The room of the studio, walls and bright windows, turned into the light that comes from everywhere. Its `texture` is for `scene.environment`; call its `dispose` when the scene ends.

```ts signature
function room(renderer: THREE.WebGPURenderer): THREE.RenderTarget;
```

## A crowd

### Crowd

Many people far away, who walk, stand and do what their clips have, drawn in two calls.

#### crowd.object

Everybody. Add it to your scene.

```ts signature
readonly object: THREE.Group<THREE.Object3DEventMap>;
```

#### Crowd.create

Gets the data of the people, and is ready to add them.

```ts signature
static create(options: CrowdOptions): Promise<Crowd>;
```

```ts
const crowd = await Crowd.create({ renderer, camera, data: '/street.bin', most: 200 })
scene.add(crowd.object)
```

#### crowd.people

Everybody who is in the crowd.

```ts signature
get people(): readonly Someone[];
```

#### crowd.add

Lets somebody in, from the next `step` on. Without a `person` everybody is the next one of the data.

```ts signature
add(options?: JoinOptions): Someone;
```

```ts
const one = crowd.add({ at: [2, 0, -20], facing: Math.PI / 2, moves: ['walk'], since: 0.4 })
```

#### crowd.remove

Lets somebody go, from the next `step` on. Their place is free for somebody else.

```ts signature
remove(someone: Someone): void;
```

#### crowd.play

Tells somebody what to do next: clips by name, one after the other. The last one goes on for as long as it can.
They end the turn of the clip that they are in, and go on from where they are then.

```ts signature
play(someone: Someone, moves: readonly Move[], options?: PlayOptions): void;
```

```ts
crowd.play(one, ['stop', { clip: 'stand', turns: 2 }, 'start-left', 'walk'])
```

#### crowd.step

Moves everybody on by some seconds. Call it once a picture, before rendering. Whoever came or went shows after it, also after `step(0)`.

```ts signature
step(seconds: number): void;
```

#### crowd.dispose

Frees what the crowd used, and takes it out of the scene.

```ts signature
dispose(): void;
```

### CrowdOptions

```ts signature
interface CrowdOptions {
  // The renderer that draws the scene. It must be a WebGPURenderer, which also runs on WebGL 2.
  renderer: THREE.WebGPURenderer;
  // Whom the crowd is made of: the address of a `street.bin`, or what `openStreet` or `openCrowd` gave. Several crowds may share it.
  data: string | URL | CrowdData;
  // How many people there is room for. Everything is made for so many at the start, and nothing grows. It is 200 when left out.
  most?: number;
  // The camera that decides who is far enough for the simple net. Without it, or with an OrthographicCamera, everybody is drawn with the finer one.
  camera?: THREE.Camera;
  // Whoever of 1.70 m would be fewer pixels of the screen tall than this is drawn with the simple net. It is 54 when left out.
  swap?: number;
}
```

### JoinOptions

```ts signature
interface JoinOptions extends Spot {
  // Their place in the list of people of the data. Without it everybody is the next one, and after the last comes the first again.
  person?: number;
  // What they do, one after the other. Without it they stand.
  moves?: readonly Move[];
  // Seconds since they began with it, so that a crowd does not step as one. `at` is where they began, so somebody who walks is that much further on.
  since?: number;
}
```

### Move

A clip by its name, once, or for so many turns. Without `turns` the last one of a list goes on for as long as it can.

```ts signature
type Move = string | {
  clip: string;
  turns?: number;
};
```

### PlayOptions

```ts signature
interface PlayOptions extends Spot {
  // Begins at once. Without this they end the turn of the clip that they are in, and then no leg jumps.
  now?: boolean;
}
```

### Someone

Somebody in a crowd. `crowd.add` makes them.

#### one.person

Their place in the list of people of the data.

```ts signature
get person(): number;
```

#### one.at

Where they are now, on the floor, in the space of the crowd.

```ts signature
get at(): Vec3;
```

#### one.facing

The way they face, in radians: 0 along +Z, a quarter turn along +X.

```ts signature
get facing(): number;
```

#### one.doing

The name of the clip that plays.

```ts signature
get doing(): string;
```

#### one.box

What they lift or put down, or will lift, and where it is. `since` is the second of the crowd at which they last had it.

```ts signature
get box(): Box | undefined;
```

### Box

A box in the world: its middle, its size and which way it is turned.

```ts signature
interface Box {
  size: number[];
  at: [number, number, number];
  yaw: number;
  // when the clip began that moved it last
  since: number;
}
```

## The lists of a crowd

### CrowdLists

Who is in a crowd, and the lists they are drawn from. They hold what the last `step` left there.

```ts
const lists = new CrowdLists(openStreet(await (await fetch('/street.bin')).arrayBuffer()), { most: 200 })
```

#### lists.data

```ts signature
readonly data: CrowdData;
```

#### lists.most

```ts signature
readonly most: number;
```

#### lists.bones

`RGBA32F`: a line for each person who is there, three texels to a bone. Only the first `people.length` lines are in use.

```ts signature
readonly bones: Table<Float32Array>;
```

#### lists.who

`RG32UI`: a line for each net. Its instance `i` is the person whose line of `bones` and whose place in the data stand there.

```ts signature
readonly who: Table<Uint32Array>;
```

#### lists.counts

How many people each net draws.

```ts signature
readonly counts: Uint32Array;
```

#### lists.people

Everybody who is there. Whoever stands at place `i` here has line `i` of `bones`.

```ts signature
get people(): readonly Someone[];
```

#### lists.add

Lets somebody in. They are drawn from the next `step` on.

```ts signature
add({ person, at, facing, moves, since }?: JoinOptions): Someone;
```

#### lists.remove

Lets somebody go. The next `step` draws the others only.

```ts signature
remove(someone: Someone): void;
```

#### lists.play

Tells somebody what to do next. They go on from where they are then, or from another place or another way if you name one.

```ts signature
play(someone: Someone, moves: readonly Move[], { at, facing, now }?: PlayOptions): void;
```

#### lists.step

Moves everybody on by some seconds and writes the lists. Without an `eye` the finest net draws everybody.

```ts signature
step(seconds: number, eye?: Eye): void;
```

### ListsOptions

```ts signature
interface ListsOptions {
  // How many people there is room for. The lists are made for so many and never grow.
  most: number;
  // Whoever of 1.70 m would be fewer pixels tall than this is drawn with the simple net. It is 54 when left out.
  swap?: number;
}
```

### Eye

Where a crowd is seen from.

```ts signature
interface Eye {
  // The place of the camera, meters, in the space of the crowd.
  x: number;
  y: number;
  z: number;
  // How many pixels tall one meter is, one meter away: `height / (2 * Math.tan(fov / 2))`.
  pixels: number;
}
```

### openStreet

Opens `street.bin`, the package of a street. Throws when the bytes are something else, are cut short, or are of a version that this code does not know.

```ts signature
function openStreet(bytes: ArrayBuffer): CrowdData;
```

### openCrowd

Opens the four files of `tools/crowd/build.ts`: `crowd.json`, already parsed, `net.bin`, `people.bin` and `moves.bin`. There everybody has clips of their own.

```ts signature
function openCrowd(file: CrowdFile, nets: ArrayBuffer, people: ArrayBuffer, moves: ArrayBuffer): CrowdData;
```

### CrowdData

Whom a crowd is made of. It never changes, and several crowds may share it. `openStreet` and `openCrowd` make it.

```ts signature
interface CrowdData {
  // Who they are: age, height, hair, and the names of their clips.
  file: CrowdFile;
  // From the finest to the simplest.
  nets: CrowdNet[];
  // `R32UI`: the rows of `people.bin` one after the other, `file.row / 4` words each.
  rows: Table<Uint32Array>;
  // `RGBA32F`: a line for each person with the linear color of each zone, in a T-shirt and long trousers.
  paints: Table<Float32Array>;
}
```

### CrowdNet

One of the two nets that everybody shares.

```ts signature
interface CrowdNet {
  indices: Uint16Array;
  // One number for each point: its first bone, its second bone, the share of the first out of 255, and its zone, a byte each from the lowest.
  carried: Uint32Array;
  // Words of a row before its points.
  first: number;
  // Bytes of a row before the normals of this net.
  normals: number;
}
```

### Table

A list, and the size of the texture that it fills. The entries stand one after the other, so a buffer reads the same list without the size.

```ts signature
interface Table<A> {
  data: A;
  width: number;
  height: number;
}
```

### GLSL

For the vertex shader of a WebGL 2 page, which draws a net with `drawElementsInstanced`: `crowdPoint()` is where the point is in the
world, `crowdFacing()` the way its surface faces there, and `crowdPaint()` its linear color. The one thing it is not given by a
texture is `crowdCarried`, the list of the net, as an attribute of whole numbers.

```ts signature
const GLSL: string;
```

## The record of a person

### changePerson

The same person with something changed: what you do not name stays as it was. Fat and muscle stay when the height changes, so the weight follows.

```ts
changePerson(ana.person, { weight: 72 })
```

```ts signature
function changePerson(person: Person, { weight, ...what }: Omit<PersonOptions, 'seed'>): Person;
```

### createPerson

Makes the plain record of a person. Everything you leave out is drawn from `seed`, with values that go together.

```ts
createPerson({ seed: 7, sex: 'female', age: 34, height: 1.68, weight: 64 })
```

```ts signature
function createPerson(options?: PersonOptions): Person;
```

### describe

Every option of a person with its range, as plain data. `finishedStyles` are the cuts that look right today; the others can be asked for and are still rough.

```ts signature
const describe: () => {
  person: Field[];
  finishedStyles: string[];
};
```

### weigh

The weight of a person in kilograms.

```ts signature
const weigh: (person: Person) => number;
```

### weightLimits

The lightest and the heaviest somebody of this sex and height can be here, in kilograms.

```ts signature
const weightLimits: (person: Person) => Range;
```

### toQuery

A person as the short text of a web address: the seed, and only what differs from what the seed would give.

```ts signature
function toQuery(person: Person): string;
```

### fromQuery

Makes the person again from what `toQuery` wrote. Whatever it does not understand it leaves out.

```ts signature
function fromQuery(text: string, fallbackSeed?: number): Person;
```

### Field

One option of a person, as `describe` tells it.

```ts signature
interface Field {
  name: string;
  about: string;
  unit?: string;
  female?: Range;
  male?: Range;
  values?: readonly string[];
}
```

### HairOptions

```ts signature
interface HairOptions {
  // how the hair grows
  type?: 'straight' | 'wavy' | 'curly' | 'coily';
  // a cut by name; docs/parameters.md lists them. It decides the length.
  style?: string;
  // used when no `style` is given
  length?: 'bald' | 'shaved' | 'short' | 'medium' | 'long' | 'tied' | 'braids' | 'locs';
  // as it is now; `'gray'` is a head of gray hair
  color?: 'black' | 'darkbrown' | 'brown' | 'lightbrown' | 'blond' | 'red' | 'gray';
  // men only
  beard?: 'none' | 'stubble' | 'short' | 'full' | 'mustache' | 'goatee';
  // How much hair is lost: bare temples, a thin crown as well, or only the ring at the sides left. Women thin evenly over the top. Left out, the seed draws it by age.
  loss?: 'none' | 'temples' | 'crown' | 'ring';
  // Side and place of the parting, in cuts that have one: -1 is as far to the right of the person as the cut goes, 1 as far to the left.
  part?: number;
  // Where the parting runs to, from -1 (slanting over the head) to 1 (straight back on its own side).
  partAngle?: number;
  // how wide the waves, curls or coils are, -1 to 1
  waveSize?: number;
  // how closely waves and curls follow each other, -1 to 1
  waveRate?: number;
  // how full the hair is on top, -1 to 1
  volumeTop?: number;
  // how full it is at the sides, -1 to 1
  volumeSides?: number;
  // how full it is at the back, -1 to 1
  volumeBack?: number;
  // From -1, light hair that stands off the head, to 1, heavy hair that hangs close.
  fall?: number;
  // how much shorter some groups of locks are than others, 0 to 1
  layering?: number;
  // From -1, locks that end bluntly, to 1, locks that run to a point.
  taper?: number;
  // how uneven the ends are, 0 to 1
  tips?: number;
  // From -1, loose hair, to 1, locks that hold together in groups.
  clumps?: number;
}
```

### PersonOptions

```ts signature
interface PersonOptions {
  // Any whole number from 0 to 4294967295. Everything you leave out is drawn from it, and the same options always give the same person.
  seed?: number;
  // `'female'`, `'male'`, or anything from 0 (female) to 1 (male)
  sex?: 'female' | 'male' | number;
  // years, 18 to 90
  age?: number;
  // barefoot, in meters: 1.40 to 1.92 for women, 1.50 to 2.08 for men
  height?: number;
  // kilograms. The range follows from the height; the error names it.
  weight?: number;
  // share of the weight that is fat: 0.16 to 0.48 for women, 0.08 to 0.42 for men
  fat?: number;
  // fat-free mass index in kg/m2: 14 to 19.5 for women, 17 to 24 for men
  muscle?: number;
  // where the fat goes, from 0 (hips and thighs) to 1 (belly)
  fatPattern?: number;
  // standard deviations from the usual proportion, -2.5 to 2.5; shoulders -1.5 to 1.5
  proportions?: Partial<Proportions>;
  // `melanin` is how dark, from 0 to 1; `blood`, `tan` and `freckles` also go from 0 to 1, and freckles are not drawn yet
  skin?: Partial<Skin>;
  // weights of the blend of face shapes. Given at all, it replaces the whole blend; only the proportion between the numbers counts.
  origins?: Partial<Origins>;
  // single features of the face in standard deviations, -2.5 to 2.5; 0 is as the rest of the face has it
  face?: Partial<Record<FaceTrait, number>>;
  // one side of the face against the other, -1 to 1: 1 lifts the left side of the person most, 0 is even
  sides?: Partial<Record<SideTrait, number>>;
  hair?: HairOptions;
}
```

### FaceTrait

```ts signature
type FaceTrait = 'width' | 'jaw' | 'cheeks' | 'forehead' | 'noseWidth' | 'noseProfile' | 'eyes' | 'mouth' | 'brows' | 'browArch' | 'eyeSpacing' | 'noseBridge' | 'noseTip' | 'lips' | 'chin';
```

### HairTrait

```ts signature
type HairTrait = 'part' | 'partAngle' | 'waveSize' | 'waveRate' | 'volumeTop' | 'volumeSides' | 'volumeBack' | 'fall' | 'layering' | 'taper' | 'tips' | 'clumps';
```

### SideTrait

```ts signature
type SideTrait = 'brows' | 'lids' | 'smile';
```

### Traits

```ts signature
interface Traits {
  face: Record<FaceTrait, number>;
  // `draw` is 2 for whoever is made now: every lock has a draw of its own, so that a number moves only what it is about. Without it all locks share one, as in the files before.
  hair: Record<HairTrait, number> & {
      draw?: 2;
  };
  sides: Record<SideTrait, number>;
}
```

### Origins

Where the ancestors lived before 1500, as weights; only their proportion counts.

```ts signature
type Origins = Record<'europe' | 'africa' | 'americas' | 'eastAsia' | 'westAsia', number>;
```

### Person

The one plain object that describes a person. Weight follows from it.

```ts signature
interface Person {
  seed: number;
  // 0 female, 1 male, continuous
  sex: number;
  age: number;
  // barefoot stature, meters
  height: number;
  // fat share of body mass
  fat: number;
  // fat-free mass index, kg/m2
  muscle: number;
  // 0 hips and thighs, 1 belly
  fatPattern: number;
  // standard deviations
  proportions: Proportions;
  // standard deviations from people of the same age: a rounder upper back, a pelvis tipped forward, a head carried ahead
  posture: Posture;
  skin: Skin;
  origins: Origins;
  // what a file of version 1 holds of the face: kept with the person and never drawn. What is drawn stands in `traits`.
  face: Record<string, number>;
  // what was asked for; the rest follows from the seed
  hair: Record<string, string>;
  eyes: Record<string, string>;
  // face, hair and the two sides of the face by name; absent on everybody of version 1, who is drawn without
  traits?: Traits;
}
```

### Proportions

```ts signature
type Proportions = Record<'legs' | 'arms' | 'shoulders' | 'hips' | 'neck' | 'hands' | 'feet' | 'head', number>;
```

### Range

```ts signature
type Range = readonly [number, number];
```

### Skin

```ts signature
type Skin = Record<'melanin' | 'blood' | 'tan' | 'freckles', number>;
```
