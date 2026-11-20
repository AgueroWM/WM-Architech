# Éclairage commun (aperçus et cuisson) : ciel physique + soleil de fin d'après-midi venant du sud-ouest.
import bpy, math, os
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
# Ciel photographique CC0 (Poly Haven, sunflowers_puresky : ciel seul, cumulus jusqu à l horizon) :
# soleil de l image à 43° de hauteur, azimut 143,8°. Version 8k pour les rendus du ciel (fond du site).
HDRI = os.path.join(HERE, "scans", "hdri", "sunflowers_puresky_4k.hdr")
HDRI_8K = os.path.join(HERE, "scans", "hdri", "sunflowers_puresky_8k.hdr")
HDRI_SUN_AZIM = 143.83
HDRI_CAP = 6.0     # le soleil de l image est écrêté pour l éclairage : la lampe soleil le remplace (ombres nettes)

SUN_ELEV = math.radians(27)
SUN_AZIM = math.radians(292)   # azimut depuis +x (est), sens trigo : 270° = plein sud, 292° = sud-sud-est

def sun_vector():
    """Direction vers le soleil (repère Blender)."""
    return Vector((math.cos(SUN_AZIM) * math.cos(SUN_ELEV), math.sin(SUN_AZIM) * math.cos(SUN_ELEV), math.sin(SUN_ELEV)))

def hdri_world(world, strength=1.0, cam_strength=None):
    """HDRI tourné pour que son soleil coïncide avec la lampe soleil ; soleil écrêté hors rayons caméra."""
    nt = world.node_tree
    nt.nodes.clear()
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Rotation"].default_value[2] = math.radians(HDRI_SUN_AZIM) - SUN_AZIM
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(HDRI, check_existing=True)
    nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
    sep = nt.nodes.new("ShaderNodeSeparateColor"); comb = nt.nodes.new("ShaderNodeCombineColor")
    nt.links.new(env.outputs["Color"], sep.inputs["Color"])
    for i in range(3):
        mn = nt.nodes.new("ShaderNodeMath"); mn.operation = "MINIMUM"; mn.inputs[1].default_value = HDRI_CAP
        nt.links.new(sep.outputs[i], mn.inputs[0]); nt.links.new(mn.outputs[0], comb.inputs[i])
    amb = nt.nodes.new("ShaderNodeBackground"); amb.inputs["Strength"].default_value = strength
    nt.links.new(comb.outputs["Color"], amb.inputs["Color"])
    cam = nt.nodes.new("ShaderNodeBackground"); cam.inputs["Strength"].default_value = strength if cam_strength is None else cam_strength
    nt.links.new(env.outputs["Color"], cam.inputs["Color"])
    lp = nt.nodes.new("ShaderNodeLightPath")
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lp.outputs["Is Camera Ray"], mix.inputs["Fac"])
    nt.links.new(amb.outputs["Background"], mix.inputs[1])
    nt.links.new(cam.outputs["Background"], mix.inputs[2])
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])

def setup(scene, sky_strength=1.0, sun_strength=4.0, mode="hdri"):
    world = bpy.data.worlds.get('Ciel') or bpy.data.worlds.new('Ciel')
    scene.world = world
    try:
        world.use_nodes = True
    except Exception:
        pass
    nt = world.node_tree
    if mode == "hdri":
        hdri_world(world, sky_strength)
    else:   # ancien ciel physique (mode="ciel")
        nt.nodes.clear()
        sky = nt.nodes.new('ShaderNodeTexSky')
        sky.sky_type = 'MULTIPLE_SCATTERING'
        sky.sun_disc = False
        sky.sun_elevation = SUN_ELEV
        sky.sun_rotation = math.radians(90) - SUN_AZIM + math.pi  # rotation Blender : 0 = +Y, sens horaire
        bg = nt.nodes.new('ShaderNodeBackground')
        bg.inputs['Strength'].default_value = sky_strength
        out = nt.nodes.new('ShaderNodeOutputWorld')
        nt.links.new(sky.outputs['Color'], bg.inputs['Color'])
        nt.links.new(bg.outputs['Background'], out.inputs['Surface'])

    sd = bpy.data.lights.get('Soleil') or bpy.data.lights.new('Soleil', 'SUN')
    sd.energy = sun_strength
    sd.color = (1.0, 0.93, 0.84)
    sd.angle = math.radians(1.2)
    so = bpy.data.objects.get('Soleil') or bpy.data.objects.new('Soleil', sd)
    if so.name not in scene.collection.objects:
        scene.collection.objects.link(so)
    so.rotation_euler = (-sun_vector()).to_track_quat('-Z', 'Y').to_euler()
    # les vitrages ne doivent pas bloquer le soleil (pas de caustiques dans Cycles)
    for o in scene.objects:
        if o.type == 'MESH' and o.name.endswith('_Verre'):
            o.visible_shadow = False
    return so

def cycles_gpu(scene, samples=128):
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for t in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = t
            prefs.get_devices()
            ok = False
            for d in prefs.devices:
                d.use = d.type == t
                ok = ok or d.use
            if ok:
                break
        except Exception:
            continue
    scene.cycles.device = 'GPU'
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 2
    scene.cycles.transmission_bounces = 4
    scene.cycles.transparent_max_bounces = 8
    scene.cycles.caustics_reflective = False
    scene.cycles.caustics_refractive = False
    scene.cycles.sample_clamp_indirect = 8.0
    for vt in ('AgX', 'Filmic', 'Standard'):
        try:
            scene.view_settings.view_transform = vt
            break
        except Exception:
            continue
