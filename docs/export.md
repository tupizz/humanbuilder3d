# Export a character

Save a [character sheet](character.md) as `person.json`.
The GLB includes the [clothes](character.md#the-clothes), colors and prints in the sheet at all three sizes.
This includes prints on the original closed shoes.
Boots hide ankle socks, and long trousers over boots also hide knee socks.
The exporter leaves those socks out of the mesh, just as the page does.
An unknown piece or print stops the export and the error names it.

In a project with the package installed, run the following command with Node.js.
The installed package needs Node 20.16 or later on the 20.x line, or Node 22.3 or later.
The repository scripts use Node 26.

```sh
npx --no-install humanbuilder3d-export person.json person.glb --size medium --expressions
```

From this repository, use `npm run export -- person.json person.glb --size medium --expressions`.
The command runs locally in Node and needs no browser or graphics card.
It writes the GLB, `person.credits.txt` and four JSON bone maps next to the GLB.
The command writes all six files to a temporary folder beside the destination before replacing any file.
It replaces the GLB last.
Choose a fresh output name to keep previous exports.

## Use the library

```ts
import { createCharacter } from 'humanbuilder3d'
import { exportGLB } from 'humanbuilder3d/export'

const character = createCharacter({
  person: { seed: 41, age: 36 },
  mood: { name: 'smile', strength: 0.6 },
  move: { name: 'walk', speed: 1.2 },
})
const { glb, credits, maps, skipped, walkSpeed } = await exportGLB(character, {
  size: 'medium',
  expressions: true,
})
```

The function accepts the character object or its JSON text.
It returns the GLB as a `Uint8Array`, the credits as text and one map per program.
In a browser, serve the package's data files and licenses with its modules.
The exporter builds the meshes on the calling thread, so a web worker is a good place to call it.
Show `CharacterError.message` as text, since it can quote the file.

| Option | Command | Result |
| --- | --- | --- |
| `size` | `--size close`, `medium` or `far` | The studio's three levels of detail, with smaller textures at each step. Defaults to `close`. |
| `expressions` | `--expressions` | Adds 52 ARKit controls and sets their initial weights from the mood. By default the mesh holds the expression. |
| `pose` | `--pose stand` or `armsUp` | Initial pose and a short clip of the same name. Defaults to `stand`. |
| `moves` | `--moves walk` or `--moves none` | Extra clips, separated by commas. Defaults to every eligible move. Use `[]` for no extras. |

Choose `close` for portraits and facial animation.
As a person recedes, the page switches to `medium` below 560 pixels of body height and to `far` below 125.
At portrait scale the `far` mesh shows sharp corners around the eyes and mouth.
Each GLB contains one level, so choose the size for the closest view in your scene.

The exporter includes the sheet's move if it can record it, even with `--moves none`.
If the move is unavailable, you still get the character in the initial pose and any other eligible clips.
For a still character, leave `move` out of the sheet and request no extras.
The file uses meters, Y up and +Z forward.
The left hand is on the +X side.

## Fit and fabric

The page fits the cloth again as the joints move.
The file fits it once, in the initial pose, then the skeleton carries it.
The same cuts and level maps determine which triangles survive.
On the far mesh, covered skin can sit up to 3 mm farther inside the shirt and 1 mm inside the original shoes to clear the coarser triangles.
The original combination of a plain T-shirt, trousers and shoes keeps its previous geometry and materials.
This also preserves occasional overlaps, including 2.4 mm at one shoulder on the far mesh and 16.9 mm over one shoe during a stride.

Each piece that needs a print, ribbing or a toe cap has its own color texture.
Ribs change color only.
The texture keeps the second dye, laces and trim, but the fabric loses its angle-dependent sheen.
Mipmaps soften thin checks and stripes, especially on a sleeve seen edge on.
The page can shift a stripe slightly as the camera turns.
In the GLB it stays fixed to the cloth.
In front views without lighting, the 99th percentile of the largest channel error on flat areas was at most 4 out of 255, the same as for solid colors.
At a sleeve edge the difference reached 71 out of 255.

When the file includes a walk, the exporter opens the shorts enough for the legs to pass each other.
Across nine bodies the smallest measured gap was 8 mm and the largest change to the standing shorts was 24.7 mm.
For the exact standing cut, omit the move and use `--moves none`.

With a walk, the hem of long trousers on a new outfit follows more of the foot rotation near the ankle.
The extra influence gradually fades out along the shin.

The measurements below describe specific bodies, outfits and poses.
The [comparison commands](#compare-an-outfit) produce the pictures below in `out/pr/wardrobe`, with the page on the left and the imported GLB on the right.

| Picture | What to look for |
| --- | --- |
| `15-summer-knee-side.png` and `15-summer-knee-back.png` | At key 12 the exposed skin behind the knee differed by 23.1 mm. Skin creases stay in their initial shape. |
| `15-summer-sock.png` and `15-summer-knee-back.png` | The knit follows the bones. A point on the sock moved up to 14.6 mm away from the live fit during a stride. |
| `15-winter-bow.png` and `15-winter-turn.png` | The folded collar cannot yield to the chin. A 20-degree nod exposed 0.9 mm of neck through the collar in a pose test. |
| `12-winter-boot-step.png` | The hem rolls with the boot at key 20. Across three walking fixtures the minimum measured clearance over these boots was 5.0 mm. |
| `3-knit-cuff.png` and `3-knit-laces.png` | Compare the light on the ribs and the edges of the checks across the instep. |

## Play a clip

Select `walk` in the destination's animation player and turn on looping.
The clip has one full stride in place, sampled at 60 Hz.
The result's `walkSpeed` is the target speed used for the walk in meters per second, or `undefined` if there is no walk.
The command also prints this speed.
A sheet can ask for up to 2.5 m/s, but shorter legs can reach a run sooner.
The exporter caps the target at the person's walking limit because the running curves cannot go in the file.
For the exact average speed of the sampled stride, divide the clip's `extras.metres` by its duration in seconds.
Its `extras.metres` gives the distance to move the character forward over one loop.
The opening and closing poses match.
Select the clip named after the initial pose to return to it.

The exporter checks the data files listed by each move against the [source table](SOURCES.md#which-data-file-comes-from-which-source).
It accepts CC0 curves and keeps unknown terms out.
The walk uses only `gait.json`.
It bypasses the recorded starts and stops and never reads the CMU curves.
Only an explicit request in `moves` or `--moves` for an unavailable clip, such as `run` or `crouch`, fails before writing any files.
The CMU terms prohibit reselling motion data even after conversion, and a glTF animation track contains converted data.
Stairs need a flight in the scene and have no standalone move in the sheet.
The exporter reports skipped moves in `skipped` and on the terminal's standard error stream, including moves without a license entry or a recorder.
Each entry contains the move's `name` and the `reason` it was skipped.
A free move needs its own recording logic before the exporter can accept it.

Keep the credits with the model when you distribute it.
The GLB carries the notices for the adapted MHR body and GNM Head.
The companion file includes the Apache 2.0 terms, the tongue credit and the source acknowledgements.

## Connect the skeleton

Each JSON key names a destination slot and its value names a joint in the GLB.
The same maps are available from `boneMaps()` in `humanbuilder3d/export` and as `humanbuilder3d/maps/godot.json` and its siblings.
The maps describe names only.
Use the destination's rest pose tools to align another rig's axes and limb angles.

| Program | File | Steps |
| --- | --- | --- |
| Blender | `person.blender.json` | Import the GLB through File > Import > glTF 2.0. Select the armature and choose the action in the Action Editor. A script that expects `.L` and `.R` can look up each source bone by the corresponding key. |
| Godot | `person.godot.json` | Apply the [import settings](#import-in-godot-452) below. Open Advanced Import Settings and assign the BoneMap under Skeleton > Retarget. Reimport and play a clip in AnimationPlayer. |
| Unity | `person.unity.json` | Import through a glTF importer that exposes a skinned hierarchy. Build a Humanoid avatar, assign HumanBodyBones slots from the map, then check the T-pose in Configure. |
| Unreal | `person.unreal.json` | Import a skeletal mesh. In an IK Rig, set the pelvis as retarget root and build chains using the UE4 mannequin names in the map. Align the poses in IK Retargeter. |

Keep helpers and twist bones in the skeleton even when a target has no slot for them.

### Render in Blender Cycles

In Blender 5.2.1, set Render Properties > Light Paths > Max Bounces > Transparent to 64.
The default of 8 can leave black holes where many transparent strands overlap.
From the Python console, run `bpy.context.scene.cycles.transparent_max_bounces = 64`.

### Import in Godot 4.5.2

1. Copy [character.gd](../tools/export/godot/character.gd) into your Godot project.
   Select the GLB in the FileSystem dock and assign the script under Import > Import Script.
   It restores the initial expression, the specular factors and the second UV set for hems.
2. Under Meshes, turn off Ensure Tangents.
   The GLB already supplies tangents for the hems.
   Generating them for untextured mouth parts can produce UV errors.
3. Under Animation, set FPS to 60 and turn off Remove Immutable Tracks.
   Otherwise, switching from `walk` to `stand` can leave joints in the walking pose.
   Click Reimport.
4. To retarget other animations, place `person.godot.json` at the project root.
   Save the following code as an editor script, open it in the Script editor and choose File > Run.

```text
@tool
extends EditorScript

func _run():
    var slots = JSON.parse_string(FileAccess.get_file_as_string("res://person.godot.json"))
    var map = BoneMap.new()
    map.profile = SkeletonProfileHumanoid.new()
    for slot in slots:
        map.set_skeleton_bone_name(slot, slots[slot])
    var error = ResourceSaver.save(map, "res://person.tres")
    if error != OK:
        push_error(error_string(error))
```

Assign the resulting `person.tres` as the BoneMap in Advanced Import Settings and reimport.
We ran this script in the Godot 4.5.2 editor and checked all 56 slots after reloading the saved resource.

The [import check](../tools/export/godot/check.gd) uses the Godot editor build to load the GLB directly.
It calls `document.generate_scene(state, 60.0, false, false)` to keep the constant tracks and applies `character.gd` to the returned scene.
In a game, use the reimported scene so the editor script can stay out of the build.

## What changes in the picture

The sheet's mood sets the facial muscles and lid position.
Its gaze, head tilt and expression lines stay on the page.
Skin pigment, creases and facial hair use vertex colors.
PNG textures carry skin detail, the iris, hair coverage, brows and the weave.
Keep the imported alpha modes and texture mipmaps.
Short bangs and beards mix cutout strands (`MASK`) with translucent strands (`BLEND`).
Forcing every strand to use a cutoff can leave gaps in a mustache and blunt the tips of the bangs.
Individual hairs can still look softer or group together as the camera moves away.
Each hair triangle appears once in the file.
Hanging locks use a two-sided material so they stay visible from underneath.
Keep the top of the head single-sided to avoid a dark outline.
Duplicating the triangles with reversed winding can turn even white hair black in Blender Cycles.
A second UV set places a normal map along the hems.
The close and medium meshes also keep the cloth folds.
The smaller meshes simplify the teeth, gums and tongue.
For a distant character with closed lips and no editable shapes, the exporter leaves out the inside of the mouth and the lashes.
The exported material uses ordinary metallic-roughness shading.
Viewers that ignore `KHR_materials_specular` can show a gray sheen on hair, the eyes and the inside of the mouth.
The eye has a painted reflection, hair cards keep a fixed orientation, and the cloth keeps the folds of the initial pose.
Close up, you can see less depth in the eyes, less light through the skin, changes in curls and fewer small folds when an arm moves.

For parts that stay still during an expression, the exporter stores one zero displacement.
The Unreal Engine 5.9 importer source shows that a target with no backing data can make the importer skip the entire face.
We have not run that import in Unreal.

The face stores a normal change only where the expression turns a surface normal by more than one degree.
It stores its target names in `meshes[].extras.targetNames`.
If an importer separates the face by material, drive the same target on each part.
Use `eyeBlinkLeft` and `eyeBlinkRight` for the lids and `jawOpen` to move the chin, beard, lower teeth and tongue together.
When driving the jaw bone directly, leave `jawOpen` at zero to avoid applying the movement twice.

Each editable blink turns the upper lashes down and draws the eyeball back by 1.6 mm times the head scale at full closure.
Keep the `Lashes` material two-sided so the upper lashes stay visible as they turn down.
The page also adjusts the lid and the curl of the lashes halfway through the blink.
ARKit's 52 controls have no separate halfway shape, so the GLB interpolates between the open and closed poses.
Halfway through, the upper lashes can already hang over the iris, and some can intersect the cornea near their roots.
The lid can cover slightly more or less of the eye.
In a front view of four eyes on two characters, the visible cornea differed from the page by -1.89 to +2.64 mm² at 50% closure and -4.21 to +1.25 mm² at 75%.
The areas matched with the eyes open and at full closure.

## Reproduce the checks

Run the integration test to build a disposable package, remove the three CMU data files and compare the API and command output byte for byte.
The picture checks need Playwright and Chromium.
Install the Khronos validator in the scratch folder and generate the fixtures.

```sh
node tools/export/package.ts
npm install --prefix out/validator --ignore-scripts --no-audit --no-fund --save-exact gltf-validator@2.0.0-dev.3.10
node tools/export/verify.ts
node tools/export/photos.ts
node tools/export/photos.ts close-editable:blink close-editable:jaw
node tools/export/photos.ts medium-baked:stand far-baked:stand
node tools/export/photos.ts lila:stand oscar:stand iris:stand dario:stand
node tools/export/photos.ts alma:stand hugo:stand clara:stand nilo:stand
node tools/export/photos.ts oscar:face medium-oscar:face armsUp:nape
```

The verifier exports each member of the [cast](character.md) without options, then exports editable versions as `cast-01.glb` through `cast-08.glb`.
Pass eight sheet paths to replace the editable cases, or use `--samples` to reproduce the original hair checks.
The `sample-01` fixture checks self-shadowing at the neck.
The other twelve seeds are drawn independently.
The tools write validation reports, paired studio pictures and joint references under `out/pr`.
The left image is the page's figure and the right image is the GLB loaded by three.js.
Use a clean proof folder for each run.

With Blender and Godot 4.5.2 on the path, run the import checks from the repository root.

```sh
blender --background --factory-startup --python-exit-code 1 --python tools/export/blender.py -- out/pr
godot --path tools/export/godot --script check.gd -- "$PWD/out/pr"
```

Add `--headless` to the Godot command for data checks without pictures.
The scripts import each GLB and write per-joint distances in millimeters to `blender.json` and `godot.json`.
They report an error for a difference over 1 mm.

We tested the cast in Godot 4.5.2 on Linux with the editor importer and GLTFDocument.
The runtime check verified all 97 joints, the animation tracks, the return from `walk` to `stand` and the 52 shapes on editable faces.
It also checked the initial expression, moved both lids and the jaw, and played a native arm animation through the 56-slot humanoid map.
We inspected the poses in Forward+ with Vulkan software rendering.
We have not tested Unity or Unreal.

### Compare an outfit

Install the validator as above.
Run the following commands from the repository root with Chromium and FFmpeg available.

```sh
node tools/export/wardrobe.ts 3 summer winter knit
node tools/export/wardrobe.ts 12 winter
node tools/export/wardrobe.ts 15 summer winter
node tools/export/compare.ts --page 3-summer 3-winter 3-knit 12-winter 15-summer 15-winter
node tools/export/walk.ts --page 3-summer 3-winter
node tools/export/clearance.ts 3-summer 3-winter 12-winter 15-summer
node tools/export/clearance.ts --armsUp 15-summer
node tools/export/wardrobe.ts 15 summer --still
node tools/export/clearance.ts --still 15-summer
```

The number selects a body from [the clothing cases](../tools/clothes/cases.ts).
Each sheet shows standing, raised arms and a walking pose in rows, with front, side and back views in pairs.
The MP4 files sample a full stride at 30 frames per second.
The clearance check reads the GLB positions, weights and animation keys.
It compares the initial fit at every indexed vertex and samples intersections at vertices and triangle centers from 16 viewing directions.
In the JSON reports, frame `-1` is the initial pose and positive depths indicate exposed overlap in millimeters.
The check can miss a narrow intersection between samples.
