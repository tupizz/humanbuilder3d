# godot --path tools/export/godot --script check.gd -- /absolute/path/to/out/pr
extends SceneTree

const CharacterImport = preload("res://character.gd")

var directory: String
var results := {}
var failed := false

func _initialize() -> void:
    if DisplayServer.get_name() != "headless":
        root.msaa_3d = Viewport.MSAA_4X
    directory = OS.get_cmdline_user_args()[0]
    run.call_deferred()

func read(path: String) -> Dictionary:
    return JSON.parse_string(FileAccess.get_file_as_string(path))

func check(ok: bool, reason: String) -> bool:
    if not ok:
        failed = true
        push_error(reason)
    return ok

func vector(a: Array) -> Vector3:
    return Vector3(a[0], a[1], a[2])

func capture(path: String) -> void:
    if DisplayServer.get_name() == "headless":
        return
    await process_frame
    await RenderingServer.frame_post_draw
    var picture := root.get_texture().get_image()
    check(picture.save_png(path) == OK, "Cannot save " + path)

func profile_for(stem: String, skeleton: Skeleton3D) -> BoneMap:
    var map := BoneMap.new()
    map.profile = SkeletonProfileHumanoid.new()
    var slots := read(stem + ".godot.json")
    for slot in slots:
        var joint: String = slots[slot]
        if not check(map.profile.find_bone(slot) >= 0 and skeleton.find_bone(joint) >= 0, "Missing " + slot + " or " + joint):
            continue
        map.set_skeleton_bone_name(slot, joint)
        check(map.get_skeleton_bone_name(slot) == joint, "Mapping failed for " + slot)
    check(map.profile.bone_size == slots.size(), "Incomplete SkeletonProfileHumanoid")
    return map

# A native Godot rotation track authored against a profile slot. Resolve the target through the saved BoneMap.
func animate(map: BoneMap, skeleton: Skeleton3D, player: AnimationPlayer, stem: String) -> void:
    player.stop(true)
    var clip := Animation.new()
    clip.length = 1.0
    var track := clip.add_track(Animation.TYPE_ROTATION_3D)
    var joint := map.get_skeleton_bone_name(&"LeftUpperArm")
    var arm := skeleton.find_bone(joint)
    var hand := skeleton.find_bone(map.get_skeleton_bone_name(&"LeftHand"))
    var before := skeleton.get_bone_global_pose(hand).origin
    var base := player.get_node(player.root_node)
    clip.track_set_path(track, NodePath(str(base.get_path_to(skeleton)) + ":" + str(joint)))
    var rest := skeleton.get_bone_pose_rotation(arm)
    clip.rotation_track_insert_key(track, 0.0, rest)
    clip.rotation_track_insert_key(track, 1.0, Quaternion(Vector3.BACK, 1.4) * rest)
    var library := AnimationLibrary.new()
    library.add_animation(&"lift", clip)
    player.add_animation_library(&"native", library)
    player.play(&"native/lift")
    player.advance(0.8)
    player.pause()
    skeleton.force_update_all_bone_transforms()
    var travel := skeleton.get_bone_global_pose(hand).origin.distance_to(before)
    check(travel > 0.1, "Godot did not move the mapped hand")
    results["native"] = {"slot": "LeftUpperArm", "joint": joint, "handMM": travel * 1000}
    await capture(stem + "-native.godot.png")

# A static clip can lose its tracks on import. Starting in the default pose would hide that.
func walk_then_stand(skeleton: Skeleton3D, player: AnimationPlayer, positions: Dictionary, stem: String) -> void:
    if not check(player.has_animation(&"walk") and player.has_animation(&"stand"), "Missing walk or stand"):
        return
    var errors := {}
    for clip in [&"walk", &"stand"]:
        player.play(clip)
        player.seek(player.get_animation(clip).length * 0.25, true)
        player.pause()
        skeleton.force_update_all_bone_transforms()
        var worst := 0.0
        for joint in positions:
            var id := skeleton.find_bone(joint)
            if id < 0:
                continue
            var at := skeleton.global_transform * skeleton.get_bone_global_pose(id).origin
            worst = maxf(worst, 1000.0 * at.distance_to(vector(positions[joint])))
        errors[clip] = worst
    results["walkThenStandMM"] = errors
    check(errors[&"walk"] > 20.0, "Walk never left the standing pose")
    check(errors[&"stand"] < 1.0, "Stand did not restore every joint after walk")
    await capture(stem + "-after-walk.godot.png")

func render(model: Node, skeleton: Skeleton3D, player: AnimationPlayer, path: String, map: BoneMap) -> void:
    var wanted := read(path)
    var folder := Node3D.new()
    root.add_child(folder)
    var view: Dictionary = wanted.camera
    var q: Array = view.quaternion
    var camera := Camera3D.new()
    folder.add_child(camera)
    camera.fov = view.fov
    camera.global_transform = Transform3D(Basis(Quaternion(q[0], q[1], q[2], q[3])), vector(view.position))
    camera.make_current()
    var env := Environment.new()
    env.background_mode = Environment.BG_COLOR
    env.background_color = Color(0.24, 0.22, 0.21)
    env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
    env.ambient_light_color = Color(0.65, 0.63, 0.61)
    env.ambient_light_energy = 1.1
    camera.environment = env
    for spec in wanted.lights:
        var sun := DirectionalLight3D.new()
        folder.add_child(sun)
        sun.look_at(-vector(spec.direction), Vector3.UP)
        sun.light_color = Color(spec.color[0], spec.color[1], spec.color[2]).linear_to_srgb()
        # Use the reference directions with a diffuse scale for Forward+.
        sun.light_energy = spec.power / 2.5
        sun.shadow_blur = 2.5
        sun.directional_shadow_max_distance = camera.position.length() + 2.5
        sun.shadow_enabled = true
    player.play(wanted.name)
    player.seek(wanted.step / 60.0, true)
    player.pause()
    skeleton.force_update_all_bone_transforms()
    var controls: Dictionary = wanted.get("controls", {})
    var applied := {}
    for mesh in model.find_children("*", "MeshInstance3D", true, false):
        if not controls.is_empty():
            for i in mesh.get_blend_shape_count():
                mesh.set_blend_shape_value(i, 0)
        for slot in controls:
            var index: int = mesh.find_blend_shape_by_name(slot)
            if index >= 0:
                mesh.set_blend_shape_value(index, controls[slot])
                check(absf(mesh.get_blend_shape_value(index) - controls[slot]) < 0.0001, "Weight not applied to " + slot)
                var peak := 0.0
                for s in mesh.mesh.get_surface_count():
                    var rest: PackedVector3Array = mesh.mesh.surface_get_arrays(s)[Mesh.ARRAY_VERTEX]
                    var shape: PackedVector3Array = mesh.mesh.surface_get_blend_shape_arrays(s)[index][Mesh.ARRAY_VERTEX]
                    for v in rest.size():
                        var by := shape[v] - rest[v] if mesh.mesh.blend_shape_mode == Mesh.BLEND_SHAPE_MODE_NORMALIZED else shape[v]
                        peak = maxf(peak, by.length() * controls[slot] * 1000)
                check(peak > 1 and peak < 60, "Unexpected displacement of " + slot)
                applied[slot] = peak
    check(applied.size() == controls.size(), "Missing face controls in " + path)
    var delta := {}
    var worst := 0.0
    for joint in wanted.positions:
        var id := skeleton.find_bone(joint)
        if not check(id >= 0, "No bone " + joint):
            continue
        var p := skeleton.global_transform * skeleton.get_bone_global_pose(id).origin
        var mm := p.distance_to(vector(wanted.positions[joint])) * 1000
        delta[joint] = mm
        worst = maxf(worst, mm)
    results[path.get_file()] = {"maxMM": worst, "jointsMM": delta, "model": model.name, "faceMM": applied}
    check(worst < 1.0, "A joint differs by over 1 mm in " + path)
    await capture(path.replace(".joints.json", ".godot.png"))
    if path.ends_with("/stand-stand.joints.json"):
        await walk_then_stand(skeleton, player, wanted.positions, directory.path_join("stand"))
        camera.fov *= 1.35
        await animate(map, skeleton, player, directory.path_join("stand"))
    folder.free()

func run() -> void:
    var files := DirAccess.get_files_at(directory)
    for file in files:
        if not file.ends_with(".glb"):
            continue
        var doc := GLTFDocument.new()
        var state := GLTFState.new()
        var stem := directory.path_join(file.get_basename())
        if not check(doc.append_from_file(stem + ".glb", state) == OK, "Failed to read " + file):
            continue
        # Keep the stand keys even when every value equals the bind pose.
        var model := doc.generate_scene(state, 60.0, false, false)
        if not check(model != null, "Failed to create the scene for " + file):
            continue
        CharacterImport.restore(model, stem + ".glb")
        root.add_child(model)
        var bones := model.find_children("*", "Skeleton3D", true, false)
        var players := model.find_children("*", "AnimationPlayer", true, false)
        if not check(bones.size() == 1 and players.size() == 1, "Check skeleton and animation in " + file):
            model.free()
            continue
        var skeleton: Skeleton3D = bones[0]
        var player: AnimationPlayer = players[0]
        var map := profile_for(stem, skeleton)
        var meshes := model.find_children("*", "MeshInstance3D", true, false)
        check(meshes.size() > 0, "No meshes in " + file)
        check(skeleton.get_bone_count() == 97, "Incomplete skeleton in " + file)
        var counts := {}
        for clip in state.json.animations:
            if check(player.has_animation(clip.name), "Missing " + clip.name + " in " + file):
                counts[clip.name] = player.get_animation(clip.name).get_track_count()
                check(counts[clip.name] == clip.channels.size(), "Dropped keys in " + file + " " + clip.name)
        var weights := {}
        var expected_meshes := 0
        for entry in state.json.meshes:
            if entry.has("weights"):
                expected_meshes += 1
            var values: Array = entry.get("weights", [])
            for i in values.size():
                if values[i] != 0:
                    weights[entry.extras.targetNames[i]] = values[i]
        var editable := 0
        for mesh in meshes:
            if mesh.get_blend_shape_count():
                editable += 1
                check(mesh.get_blend_shape_count() == 52, "Missing shapes in " + file)
                for slot in weights:
                    var idx: int = mesh.find_blend_shape_by_name(slot)
                    check(idx >= 0 and absf(mesh.get_blend_shape_value(idx) - weights[slot]) < 0.0001, "Missing initial shape " + slot + " in " + file)
        check(editable == expected_meshes, "Missing editable mesh in " + file)
        results[file] = {
            "bones": skeleton.get_bone_count(), "slots": map.profile.bone_size, "meshes": meshes.size(),
            "tracks": counts, "editableMeshes": editable, "initial": weights,
        }
        for other in files:
            # A reference ends in -<view>.joints.json. Model names can share a prefix.
            if other.ends_with(".joints.json") and other.rsplit("-", true, 1)[0] == file.get_basename():
                await render(model, skeleton, player, directory.path_join(other), map)
        model.free()
        var report := FileAccess.open(directory.path_join("godot.json"), FileAccess.WRITE)
        report.store_string(JSON.stringify(results, "  "))
        report.close()
    check(results.has("native"), "No Godot animation check")
    quit(1 if failed else 0)
