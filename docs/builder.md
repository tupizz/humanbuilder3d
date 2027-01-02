# Character builder

Mount the editor in any element with a width and height.
It brings its own 3D preview, controls and file menu.
The rest of the page receives a [character](character.md) whenever someone makes a change.

## Add the editor

[Install the package and three.js](install.md), then run this in the browser.

```ts
import { createCharacter } from 'humanbuilder3d'
import { createBuilder } from 'humanbuilder3d/builder'

const host = document.createElement('div')
host.style.height = '80dvh'
document.body.append(host)

const query = new URLSearchParams(location.search)
const editor = createBuilder(host, {
  character: query.has('character') || query.has('s')
    ? location.href
    : createCharacter({ name: 'Rosa', person: { seed: 82 } }),
  onChange(character) {
    document.title = character.name ?? 'Character builder'
  },
})

document.title = editor.character.name ?? 'Character builder'
```

The editor mounts the controls immediately and loads the 3D preview in the background.
It starts drawing when the element has room and follows changes to its size.
Set `editor.language = 'pt'` or `editor.language = 'en'` to change labels and keep the current tab, preview and undo history.
Call `editor.dispose()` before removing the element, including when a component unmounts.
You can mount another editor there or run several on the same page.

See the [standalone example](../examples/builder) and [React component](../examples/react-three-fiber/builder.tsx).
For React, run the example and open `/builder.html`.

## Read or replace a character

`editor.character` gives you a copy of the current file as an object.
You can pass it to `people.add` in a scene, serialize it with `writeCharacter` or keep it for later.

`editor.open(character)` accepts that object, a JSON file as text, a full URL or the query returned by `toLink`.
It also reads older links that start with `?s=`.
It returns `true` on success.
If a file or link has errors, the editor shows the reader's message as text, returns `false` and keeps the previous character and undo history.
Opening a different character is one undo step.

## Options

| Option | Effect |
| --- | --- |
| `character` | Accepts the same inputs as `open` and starts with an empty undo history. Invalid input shows the error and falls back to the default character from seed 7. |
| `onChange` | Receives a fresh copy for each change, including undo, redo and each step of a drag. |
| `loading` | Your own element in place of the spinner. Style it on the page and remove it in `onReady`. When both are supplied the controls wait for the reveal. |
| `onProgress({ part, share })` | Tracks the first preview from 0 to 1. The stages are `files`, `person`, `materials` and `upload`. Background preparation does not restart it. |
| `onLoadError(error)` | Show your own retry action while your `loading` element is still on the page. Otherwise the editor shows its own error. |
| `onReady(studio)` | Runs once when the preview has drawn its first character. Return a promise to hold the pose during a transition. The builder owns this camera. It frames the person again with each move and each new window size, and keeps the side, the tilt and the zoom the camera has. Only the closest zoom can get lost: the camera comes no nearer than 0.4 m, which is less of a zoom in a wider window. Opening or leaving Move, Face, Hair or Mood sets the zoom and the tilt again, and so does a person with another seed. The side is set again too, until the visitor has touched the camera. |
| `parts` | An array of tabs in display order. Choose at least one of `body`, `face`, `hair`, `clothes`, `mood`, `move`. All six appear by default. |
| `initialPart` | The first tab to show. Defaults to the first visible tab. |
| `language` | English (`en`, the default) or Brazilian Portuguese (`pt` or `pt-BR`). |
| `storageKey` | Key for saving on this device. Use different keys for separate slots. Defaults to `humanbuilder3d:character`. |
| `forceWebGL` | Use WebGL 2 even if WebGPU is available. |

## Controls and files

Tap the name to edit it.
Drag the person to turn them and pinch to zoom.
Face, hair and mood bring the camera close.
**Cut** lists styles for the current hair type and keeps the style loaded from the file.
The **Unfinished** group contains styles still in development.
If you change the hair type and the cut no longer fits, one undo restores both.
Choosing a haircut turns off hair loss so you can see the cut.
Use **Hair loss** to restore the pattern for the person's age or choose another one.
**Shape**, **Eyes**, **Nose**, **Mouth** and **Asymmetry** under Face move one feature each and leave the others alone.
Under Hair, **Parting**, **Waves**, **Volume** and **Locks** vary the cut, and only what the cut can show is listed.
Changing the haircut keeps the face.
A new face draws the features again and keeps the hair.
A drag on a slider counts as one step for undo.
Use Ctrl+Z or Command+Z to undo, and add Shift to redo.
Ctrl+Y works too.

The die rolls all visible parts.
**Randomize** changes only the open part.
In **Clothes**, choosing a different garment keeps its color and pattern.
Use **Randomize** on that tab to replace the outfit and clear its patterns.

The editor prepares the next roll in the background.
Tapping the die or picking a new cut on the current body gives the fitting priority over learning how clothes and eyelids move.
Any caller can request the same priority with `people.prepare([person], { sooner: true })`, even if preparation has already started.
Canceling a second request stops that caller's wait and leaves the original preparation available.

**New face** changes the blend of facial features and keeps the skin tone.
The current head model leaves the individual face fields in the file untouched.
A file always holds the whole character, including hidden parts.

**File** saves or opens a JSON file.
You can also drop a file into the editor.
**Save on device** uses local storage on this site.
**Copy link** copies the current page address with the character as its query.
Pass the link as `character` when the page opens, as in the example above.
**Copy code** provides a small program for a page with a canvas.
If the browser blocks clipboard access, you can copy the selected text by hand.

## Match the page

Set these CSS variables on the element that holds the editor.
The controls live in a shadow tree, so page styles for buttons, sliders and canvases stay outside it.

```css
.character-editor {
  height: 640px;
  --hb-paper: #faf9f6;
  --hb-ink: #232320;
  --hb-accent: #315d51;
  --hb-on-accent: white;
  --hb-radius: 14px;
}
```

The controls sit below the preview in narrow elements and beside it from 700 CSS pixels wide.
