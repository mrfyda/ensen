"""How the light that comes in at the windows spreads through a cab: Cycles bakes it, with all that it bounces off, once and for all.

Large faces keep it in a picture, the light map; small things keep it at their corners. 1 is as bright as the open sky.
"""
import math

import bpy
import numpy as np

from .bake import TO_BLENDER, to_object

LIGHT = "Light"


def _surface(image=None):
    """Matt, in each corner's own colour: what a cab is lit by does not depend on where it is seen from."""
    m = bpy.data.materials.new("baked")
    m.use_nodes = True
    tree = m.node_tree
    tree.nodes.clear()
    colour, matt, out = tree.nodes.new("ShaderNodeVertexColor"), tree.nodes.new("ShaderNodeBsdfDiffuse"), tree.nodes.new("ShaderNodeOutputMaterial")
    colour.layer_name = "Color"
    tree.links.new(colour.outputs["Color"], matt.inputs["Color"])
    tree.links.new(matt.outputs["BSDF"], out.inputs["Surface"])
    if image:
        node = tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        tree.nodes.active = node
    return m


def sky(ground=0.32):
    """The open sky, with the land below it a third as bright."""
    world = bpy.data.worlds.new("sky")
    bpy.context.scene.world = world
    world.use_nodes = True
    tree = world.node_tree
    tree.nodes.clear()
    at, part, step, back, out = (tree.nodes.new(n) for n in ("ShaderNodeTexCoord", "ShaderNodeSeparateXYZ", "ShaderNodeMapRange", "ShaderNodeBackground", "ShaderNodeOutputWorld"))
    step.inputs["From Min"].default_value, step.inputs["From Max"].default_value = -0.06, 0.06
    step.inputs["To Min"].default_value, step.inputs["To Max"].default_value = ground, 1.0
    tree.links.new(at.outputs["Generated"], part.inputs["Vector"])
    tree.links.new(part.outputs["Z"], step.inputs["Value"])
    tree.links.new(step.outputs["Result"], back.inputs["Strength"])
    tree.links.new(back.outputs["Background"], out.inputs["Surface"])


def _only(objects):
    bpy.ops.object.select_all(action="DESELECT")
    for ob in objects:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def spread_out(zones, size):
    """Lays the faces of several objects out on one picture, each with as many points a metre as its share says, and makes them one object."""
    for ob, share in zones:
        _only([ob])
        ob.data.uv_layers.new(name="UVMap")
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=0.0)
        bpy.ops.object.mode_set(mode="OBJECT")
        me = ob.data
        uv = np.empty(len(me.loops) * 2)
        me.uv_layers.active.data.foreach_get("uv", uv)
        t = uv.reshape(-1, 3, 2)
        flat = np.abs(np.cross(np.c_[t[:, 1] - t[:, 0], np.zeros(len(t))], np.c_[t[:, 2] - t[:, 0], np.zeros(len(t))])[:, 2]).sum() / 2
        area = np.empty(len(me.polygons)); me.polygons.foreach_get("area", area)
        me.uv_layers.active.data.foreach_set("uv", uv * share * math.sqrt(area.sum() / flat))
    _only([ob for ob, _ in zones])
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, margin=2.5 / size, margin_method="FRACTION", shape_method="AABB")
    bpy.ops.object.mode_set(mode="OBJECT")
    return ob


def cycles(samples):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("METAL", "OPTIX", "CUDA", "HIP"):         # a graphics card if there is one, for it is many times as fast
        try:
            prefs.compute_device_type = kind
        except TypeError:
            continue
        prefs.get_devices()
        scene.cycles.device = "GPU"
        break
    scene.cycles.samples, scene.cycles.use_adaptive_sampling = samples, False
    scene.cycles.max_bounces = scene.cycles.diffuse_bounces = 6
    scene.cycles.sample_clamp_indirect = 4
    bake = scene.render.bake
    bake.use_pass_direct, bake.use_pass_indirect, bake.use_pass_color = True, True, False
    bake.margin, bake.margin_type = 6, "EXTEND"


def suns(lights, angle=2.0):
    """In place of the sky: lights far off, each as the way it stands (x, y, z) and its strength. What they give a face that looks straight at all of them comes to 1."""
    from mathutils import Vector
    scene, whole = bpy.context.scene, sum(share for *_, share in lights)
    scene.world = None
    for i, (x, y, z, share) in enumerate(lights):
        light = bpy.data.lights.new(f"far-{i}", "SUN")
        light.energy, light.angle = math.pi * share / whole, math.radians(angle)
        ob = bpy.data.objects.new(light.name, light)
        ob.rotation_euler = Vector((TO_BLENDER @ np.array((x, y, z), float)).tolist()).to_track_quat("Z", "Y").to_euler()
        scene.collection.objects.link(ob)
    scene.render.bake.use_pass_indirect = False


def to_picture(ob, size):
    """The light on an object, as an array of rows from its foot up."""
    image = bpy.data.images.new("light", size, size, float_buffer=True)
    ob.data.materials.clear()
    ob.data.materials.append(_surface(image))
    _only([ob])
    bpy.context.scene.render.bake.target = "IMAGE_TEXTURES"
    bpy.ops.object.bake(type="DIFFUSE")
    out = np.empty(size * size * 4, np.float32)
    image.pixels.foreach_get(out)
    return out.reshape(size, size, 4)


def smooth(light, folder):
    """The same without the grain that a bake leaves, by Blender's own denoiser, which works on what is rendered: so the picture is rendered."""
    size, scene = len(light), bpy.data.scenes.new("smooth")
    image = bpy.data.images.new("grainy", size, size, float_buffer=True)
    image.pixels.foreach_set(light.astype(np.float32).ravel())
    tree = scene.compositing_node_group = bpy.data.node_groups.new("smooth", "CompositorNodeTree")
    tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    source, clean, out = (tree.nodes.new(n) for n in ("CompositorNodeImage", "CompositorNodeDenoise", "NodeGroupOutput"))
    source.image = image
    tree.links.new(source.outputs["Image"], clean.inputs["Image"])
    tree.links.new(clean.outputs[0], out.inputs[0])
    eye = bpy.data.objects.new("eye", bpy.data.cameras.new("eye"))
    scene.collection.objects.link(eye)
    render, path = scene.render, folder / "smooth.exr"
    scene.camera, render.engine, scene.cycles.samples = eye, "CYCLES", 1
    render.resolution_x = render.resolution_y = size
    render.resolution_percentage, render.filepath = 100, str(path)
    render.image_settings.file_format, render.image_settings.color_depth = "OPEN_EXR", "32"
    bpy.ops.render.render(write_still=True, scene=scene.name)
    done = bpy.data.images.load(str(path))
    out = np.empty(size * size * 4, np.float32)
    done.pixels.foreach_get(out)
    path.unlink()
    bpy.data.scenes.remove(scene)
    return out.reshape(size, size, 4)


def to_corners(objects):
    """The light at every corner of each object, as one number."""
    seen = {}
    for ob in objects:
        attribute = ob.data.color_attributes.new(LIGHT, "FLOAT_COLOR", "POINT")
        ob.data.color_attributes.active_color = attribute
    _only(objects)
    bpy.context.scene.render.bake.target = "VERTEX_COLORS"
    bpy.ops.object.bake(type="DIFFUSE")
    for ob in objects:
        c = np.empty(len(ob.data.vertices) * 4, np.float32)
        attribute = ob.data.color_attributes[LIGHT]
        attribute.data.foreach_get("color", c)
        seen[ob.name] = c.reshape(-1, 4)[:, :3] @ (0.2126, 0.7152, 0.0722)
        ob.data.color_attributes.remove(attribute)
        ob.data.color_attributes.active_color = ob.data.color_attributes["Color"]
    return seen


def add(name, mesh, collection, frame=None):
    """An object of (corners, normals, paints, faces), standing in a frame of its own if it has one."""
    ob = to_object(name, *mesh, np.ones(len(mesh[0])), collection)
    ob.data.materials.append(_surface())
    if frame is not None:
        turn = TO_BLENDER @ frame.axes.T @ TO_BLENDER.T
        m = np.eye(4)
        m[:3, :3], m[:3, 3] = turn, TO_BLENDER @ frame.at
        from mathutils import Matrix
        ob.matrix_world = Matrix(m.tolist())
    return ob


def save_picture(light, path, quality=88):
    """As an sRGB picture, whose steps are finest in the dark."""
    rgb = np.clip(light[:, :, :3], 0, 1)
    coded = np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * rgb ** (1 / 2.4) - 0.055)
    size = len(light)
    image = bpy.data.images.new("saved", size, size)
    image.pixels.foreach_set(np.dstack([coded, np.ones((size, size))]).astype(np.float32).ravel())
    image.filepath_raw, image.file_format = str(path), "WEBP"
    image.save(quality=quality)


def save_greys(lights, path, quality=95):
    """Several lights without colour beside each other in one picture, as their square roots."""
    grey = np.sqrt(np.clip(np.concatenate(lights, 1), 0, 1))
    image = bpy.data.images.new("saved", grey.shape[1], grey.shape[0])
    image.pixels.foreach_set(np.dstack([grey, grey, grey, np.ones_like(grey)]).astype(np.float32).ravel())
    image.filepath_raw, image.file_format = str(path), "WEBP"
    image.save(quality=quality)
