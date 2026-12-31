# Assign this file as the import script of a humanbuilder3d GLB in Godot 4.5.2.
@tool
extends EditorScenePostImport

func _post_import(scene: Node) -> Object:
    restore(scene, get_source_file())
    return scene

# Read only the JSON chunk. Godot keeps the shapes but drops the initial weights,
# the specular factors and the UV set selected for normal textures.
static func restore(scene: Node, path: String) -> void:
    var file := FileAccess.open(path, FileAccess.READ)
    if not file or file.get_32() != 0x46546c67:
        push_error("Expected a GLB from humanbuilder3d")
        return
    file.seek(12)
    var length := file.get_32()
    if file.get_32() != 0x4e4f534a or length > file.get_length() - file.get_position():
        push_error("Missing GLB JSON chunk")
        return
    var data: Dictionary = JSON.parse_string(file.get_buffer(length).get_string_from_utf8())
    var surfaces := {}
    for material in data.materials:
        surfaces[material.name] = material
    var weights := {}
    for entry in data.meshes:
        var values: Array = entry.get("weights", [])
        for i in values.size():
            weights[entry.extras.targetNames[i]] = values[i]
    var mipmaps := {}
    for node in scene.find_children("*", "MeshInstance3D", true, false):
        for i in node.get_blend_shape_count():
            var name: StringName = node.mesh.get_blend_shape_name(i)
            if weights.has(name):
                node.set_blend_shape_value(i, weights[name])
        for i in node.mesh.get_surface_count():
            var material := node.mesh.surface_get_material(i) as StandardMaterial3D
            if not material or not surfaces.has(material.resource_name):
                continue
            # GLTFDocument loads the base image alone. Match the editor's mipmaps
            # so individual hairs and the weave do not alias at a distance.
            var texture := material.albedo_texture
            if texture is ImageTexture and not mipmaps.has(texture):
                var image := texture.get_image()
                if not image.has_mipmaps():
                    image.generate_mipmaps()
                    texture.set_image(image)
                mipmaps[texture] = true
            var source: Dictionary = surfaces[material.resource_name]
            var spec: Dictionary = source.get("extensions", {}).get("KHR_materials_specular", {})
            if spec.has("specularFactor"):
                material.metallic_specular = 0.5 * spec.specularFactor
            if source.get("normalTexture", {}).get("texCoord", 0) == 1 and material.normal_enabled:
                hem(material)

# The detail slot supports UV2. The weave repeats on UV1, so pad the one-pixel
# hem strip with a flat normal to keep the seam from repeating every 12.5 cm.
static func hem(material: StandardMaterial3D) -> void:
    var strip := material.normal_texture.get_image()
    if strip.is_compressed():
        strip.decompress()
    strip.convert(Image.FORMAT_RGBA8)
    var padded := Image.create(1, strip.get_height() * 16, false, Image.FORMAT_RGBA8)
    padded.fill(Color(0.5, 0.5, 1))
    padded.blit_rect(strip, Rect2i(Vector2i.ZERO, strip.get_size()), Vector2i.ZERO)
    padded.generate_mipmaps()
    material.normal_enabled = false
    material.detail_enabled = true
    material.detail_uv_layer = BaseMaterial3D.DETAIL_UV_2
    material.detail_blend_mode = BaseMaterial3D.BLEND_MODE_MUL
    material.uv2_scale = Vector3(1, 1.0 / 16, 1)
    material.detail_normal = ImageTexture.create_from_image(padded)
