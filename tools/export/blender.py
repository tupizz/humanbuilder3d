"""blender --background --factory-startup --python-exit-code 1 --python tools/export/blender.py -- out/pr"""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Quaternion, Vector

folder = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
convert = Matrix.Rotation(math.pi / 2, 4, "X")
results = {}


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 60
    scene.render.fps_base = 1.0
    bpy.ops.import_scene.gltf(filepath=str(path), import_pack_images=True)
    rig = next(o for o in scene.objects if o.type == "ARMATURE")
    mapping = json.loads(path.with_suffix(".blender.json").read_text())
    assert all(n in rig.pose.bones for n in mapping.values()), path
    assert any(o.type == "MESH" and o.find_armature() == rig for o in scene.objects), path
    return scene, rig


def render(path, picture, rig, scene):
    wanted = json.loads(picture.read_text())
    clip = wanted["name"]
    animation = rig.animation_data
    strip = next((s for t in animation.nla_tracks for s in t.strips if clip in t.name or clip in s.action.name), None)
    animation.use_nla = False
    if strip:
        animation.action = strip.action
        if hasattr(strip, "action_slot") and strip.action_slot:
            animation.action_slot = strip.action_slot
    else:
        animation.action = next(a for a in bpy.data.actions if clip in a.name)
    scene.frame_set(round(animation.action.frame_range[0]) + wanted["step"])
    applied = set()
    for key in bpy.data.shape_keys:
        for name, weight in wanted.get("controls", {}).items():
            if name in key.key_blocks:
                key.key_blocks[name].value = weight
                applied.add(name)
    assert applied == set(wanted.get("controls", {})), picture.name
    bpy.context.view_layer.update()
    delta = {n: 1000 * (rig.matrix_world @ rig.pose.bones[n].head - convert @ Vector(p)).length
             for n, p in wanted["positions"].items()}
    cam = wanted["camera"]
    position = convert @ Vector(cam["position"])
    x, y, z, w = cam["quaternion"]
    bpy.ops.object.camera_add(location=position)
    camera = scene.camera = bpy.context.object
    camera.rotation_mode = "QUATERNION"
    camera.rotation_quaternion = convert.to_quaternion() @ Quaternion((w, x, y, z))
    camera.data.sensor_fit = "VERTICAL"
    camera.data.lens = camera.data.sensor_height / (2 * math.tan(math.radians(cam["fov"]) / 2))
    scene.world = bpy.data.worlds.new("Studio")
    scene.world.color = (0.18, 0.17, 0.16)
    for lamp in wanted["lights"]:
        bpy.ops.object.light_add(type="SUN")
        sun = bpy.context.object
        sun.rotation_euler = (convert.to_3x3() @ Vector(lamp["direction"])).to_track_quat("Z", "Y").to_euler()
        sun.data.energy = lamp["power"]
        sun.data.color = lamp["color"]
        sun.data.angle = 0.08
    scene.render.engine = "CYCLES"
    scene.cycles.transparent_max_bounces = 64
    scene.cycles.samples = 8
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 560, 780
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str(folder / picture.name.replace(".joints.json", ".blender.png"))
    bpy.ops.render.render(write_still=True)
    results[picture.name] = {"maxMM": max(delta.values()), "jointsMM": delta, "model": path.name}


for path in sorted(folder.glob("*.glb")):
    scene, rig = load(path)
    results[path.name] = {"bones": len(rig.pose.bones), "meshes": sum(o.type == "MESH" for o in scene.objects)}
    for picture in sorted(folder.glob("*.joints.json")):
        # Only the final hyphen separates the model from its view.
        if picture.name.rsplit("-", 1)[0] != path.stem:
            continue
        scene, rig = load(path)
        render(path, picture, rig, scene)
    (folder / "blender.json").write_text(json.dumps(results, indent=2))
if not any("maxMM" in v for v in results.values()):
    raise RuntimeError("No pose references found in " + str(folder))
if any(v.get("maxMM", 0) > 1 for v in results.values()):
    raise RuntimeError("A joint differs by over 1 mm. See blender.json.")
