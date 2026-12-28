import bpy, sys, mathutils
src, out = sys.argv[-2:]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src)
s = bpy.context.scene; o = bpy.data.objects
arm = [x for x in o if x.type == 'ARMATURE']; act = bpy.data.actions
print('FOUND', len([x for x in o if x.type == 'MESH']), 'meshes', len(arm), 'skeleton', len(arm[0].data.bones), 'bones', [(a.name, tuple(a.frame_range)) for a in act][:3], 'height', round(max((x.matrix_world @ mathutils.Vector(c)).z for x in o if x.type == 'MESH' for c in x.bound_box), 3))
print('SHAPES', [k.name for m in bpy.data.meshes if m.shape_keys for k in m.shape_keys.key_blocks][:8])
cam = o.new('c', bpy.data.cameras.new('c')); s.collection.objects.link(cam); s.camera = cam; cam.data.lens = 60
cam.location = (2.6, -4.2, 1.35); cam.rotation_euler = (mathutils.Vector((0, 0, .88)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
sun = o.new('l', bpy.data.lights.new('l', 'SUN')); s.collection.objects.link(sun); sun.rotation_euler = (.7, .3, .5); sun.data.energy = 2.5
w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.7, .68, .65, 1)
s.render.engine = 'CYCLES'; s.cycles.samples = 24; s.render.resolution_x, s.render.resolution_y = 420, 560; s.render.threads_mode = 'FIXED'; s.render.threads = 4
f0, f1 = act[0].frame_range
for i in range(2): s.frame_set(int(f0 + (f1 - f0) * i / 4)); s.render.filepath = f'{out}-{i}.png'; bpy.ops.render.render(write_still=True)
